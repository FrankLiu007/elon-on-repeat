#!/usr/bin/env node
/**
 * 下载 @Leah的小日记 (UCSE7JoR2i_VDrbzybpGu6ZA) 最近 20 条视频的音频 + 英文字幕。
 *
 * 产物放在 leah-english/（不入库）：
 *   leah-english/index.json          清单：标题、id、时长、音频/字幕文件名
 *   leah-english/<id>.opus           单声道 48kHz Opus 32kbps（适合精听、体积小）
 *   leah-english/<id>.en.srt         按完整句整理的英文字幕（SRT）
 *   leah-english/<id>.en.json        逐句时间戳 + 文本（方便自制学习材料）
 *
 * 原始下载中间文件放在 .cache/leah/，可断点续传。
 *
 * 用法：
 *   node scripts/leah-download.mjs --limit=1     # 先试 1 条
 *   node scripts/leah-download.mjs               # 默认 20 条
 *   node scripts/leah-download.mjs --force       # 已有也重下
 */

import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  YT_DLP,
  downloadAudio,
  fetchSubtitles,
  getVideoInfo,
  parseAutoVtt,
  run,
  transcode,
} from './yt-core.mjs'

export { parseAutoVtt }

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'leah-english')
const CACHE_DIR = path.join(ROOT, '.cache', 'leah')
const CHANNEL = 'https://www.youtube.com/@Leah%E7%9A%84%E5%B0%8F%E6%97%A5%E8%AE%B0/videos'

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 取频道最新 N 条视频的元信息 */
async function getCatalog(limit) {
  const { stdout } = await run(YT_DLP, [
    '--no-warnings', '--flat-playlist', '--dump-json',
    '--playlist-end', String(limit), CHANNEL,
  ])
  const entries = stdout.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line))
  return entries.map((e, i) => ({
    index: i + 1,
    id: e.id,
    title: e.title,
    url: `https://www.youtube.com/watch?v=${e.id}`,
  }))
}

function parseArgs(argv) {
  const opts = { limit: 20, force: false, concurrency: 2, subsOnly: false }
  for (const a of argv) {
    if (a === '--force') opts.force = true
    else if (a === '--subs-only') opts.subsOnly = true
    else if (a.startsWith('--limit=')) opts.limit = Number(a.slice(8)) || 20
    else if (a.startsWith('--concurrency=')) opts.concurrency = Math.max(1, Number(a.slice(14)) || 2)
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.mkdir(CACHE_DIR, { recursive: true })

  log(`读取频道最新 ${opts.limit} 条视频...`)
  const catalog = await getCatalog(opts.limit)
  log(`找到 ${catalog.length} 条：${catalog.map((x) => x.index).join(', ')}`)

  let ok = 0
  let failed = 0
  let cursor = 0

  const worker = async () => {
    for (;;) {
      const i = cursor++
      const item = catalog[i]
      if (!item) return
      const n = i + 1
      const opusPath = path.join(OUT_DIR, `${item.id}.opus`)
      const srtPath = path.join(OUT_DIR, `${item.id}.en.srt`)
      const jsonPath = path.join(OUT_DIR, `${item.id}.en.json`)

      try {
        const hasAudio = existsSync(opusPath)
        const hasSubs = existsSync(srtPath) && existsSync(jsonPath)
        if (!opts.force && hasAudio && hasSubs) {
          log(`· [${n}/${catalog.length}] ${item.id} · 已存在，跳过`)
          ok++
          continue
        }

        // 元数据
        let info
        try {
          info = await getVideoInfo(item.url)
        } catch {
          info = { duration: null, upload_date: null }
        }

        // 音频
        let audioBytes = 0
        if (!opts.subsOnly && (opts.force || !hasAudio)) {
          const raw = await downloadAudio(item.url, path.join(CACHE_DIR, item.id))
          audioBytes = await transcode(raw, opusPath)
        } else {
          audioBytes = hasAudio ? (await fs.stat(opusPath)).size : 0
        }

        // 字幕（429 限流时重试几轮）
        let subRes = null
        if (opts.force || !hasSubs) {
          for (let attempt = 1; attempt <= 4; attempt++) {
            try {
              subRes = await fetchSubtitles(item.url, path.join(CACHE_DIR, `${item.id}-subs`), item.id)
              break
            } catch (e) {
              if (attempt === 4) throw e
              warn(`${item.id} 字幕第 ${attempt} 次失败：${e.message}，等待重试`)
              await sleep(4000 * attempt)
            }
          }
          await fs.writeFile(srtPath, subRes.srt, 'utf8')
          await fs.writeFile(jsonPath, JSON.stringify({
            id: item.id,
            title: info.title || item.title,
            duration: info.duration ?? null,
            uploadDate: info.upload_date ?? null,
            lang: subRes.lang,
            auto: subRes.auto,
            cues: subRes.cues,
          }, null, 2), 'utf8')
        }

        log(`✓ [${n}/${catalog.length}] ${item.id} · ${(audioBytes / 1048576).toFixed(2)}MB 音频 · ${subRes ? subRes.cues.length : '已有'} 句字幕 · ${item.title}`)
        ok++
      } catch (e) {
        failed++
        warn(`✗ [${n}/${catalog.length}] ${item.id}：${e.message}`)
      }
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, () => worker()))

  // 写清单：带上时长、字幕句数和文件大小
  const manifest = []
  for (const item of catalog) {
    const jp = path.join(OUT_DIR, `${item.id}.en.json`)
    let duration = null
    let cues = null
    try {
      const j = JSON.parse(await fs.readFile(jp, 'utf8'))
      duration = j.duration ?? null
      cues = j.cues?.length ?? null
    } catch { /* ignore */ }
    const ap = path.join(OUT_DIR, `${item.id}.opus`)
    manifest.push({
      ...item,
      duration,
      cues,
      audio: existsSync(ap) ? `${item.id}.opus` : null,
      audioBytes: existsSync(ap) ? (await fs.stat(ap)).size : null,
      srt: existsSync(path.join(OUT_DIR, `${item.id}.en.srt`)) ? `${item.id}.en.srt` : null,
      json: existsSync(jp) ? `${item.id}.en.json` : null,
    })
  }
  await fs.writeFile(path.join(OUT_DIR, 'index.json'), JSON.stringify(manifest, null, 2), 'utf8')

  log(`\n完成：成功 ${ok}，失败 ${failed}；产物目录 ${OUT_DIR}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
