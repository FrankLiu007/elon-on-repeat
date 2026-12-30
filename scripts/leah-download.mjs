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
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { groupSentences } from './leah-sentences.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'leah-english')
const CACHE_DIR = path.join(ROOT, '.cache', 'leah')
const CHANNEL = 'https://www.youtube.com/@Leah%E7%9A%84%E5%B0%8F%E6%97%A5%E8%AE%B0/videos'
const YT_DLP = 'yt-dlp'
const FFMPEG = 'ffmpeg'

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function rmQuiet(p, opts) {
  try { await fs.rm(p, { force: true, ...opts }) } catch { /* ignore */ }
}

/** 跑外部命令，收集 stdout / stderr，带超时 */
async function run(cmd, args, { timeout = 20 * 60 * 1000, allowFail = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      reject(new Error(`${cmd} 超时`))
    }, timeout)
    child.stdout?.on('data', (d) => { stdout += d.toString() })
    child.stderr?.on('data', (d) => { stderr += d.toString() })
    child.on('error', (e) => {
      if (done) return
      done = true
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (code !== 0 && !allowFail) {
        const tail = stderr.trim().split('\n').filter(Boolean).pop() || `${cmd} 退出码 ${code}`
        reject(new Error(tail))
      } else {
        resolve({ code, stdout, stderr })
      }
    })
  })
}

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

/** 单次视频元数据（时长、上传日期、实际标题） */
async function getVideoInfo(url) {
  const { stdout } = await run(YT_DLP, [
    '--no-warnings', '--dump-single-json', '--skip-download', url,
  ])
  return JSON.parse(stdout)
}

/** 下载原始最佳音轨（单文件即可，不需要视频）；403 时换 player_client 重试 */
async function downloadAudio(url, workDir) {
  const clients = ['default', 'tv_embedded', 'mediaconnect', 'android_vr']
  let lastErr
  for (const client of clients) {
    await rmQuiet(workDir, { recursive: true })
    await fs.mkdir(workDir, { recursive: true })
    const args = [
      '--no-warnings', '--no-playlist',
      '-f', 'bestaudio/best',
      '--retries', '3', '--socket-timeout', '20',
      '--fragment-retries', '8', '--concurrent-fragments', '4',
      '-o', path.join(workDir, 'raw.%(ext)s'),
    ]
    if (client !== 'default') args.push('--extractor-args', `youtube:player_client=${client}`)
    args.push(url)
    try {
      await run(YT_DLP, args, { timeout: 20 * 60 * 1000 })
      const files = (await fs.readdir(workDir))
        .filter((f) => f.startsWith('raw.') && !f.endsWith('.part'))
      if (!files.length) throw new Error('音频下载完成但没找到文件')
      files.sort()
      return path.join(workDir, files[files.length - 1])
    } catch (e) {
      lastErr = e
      if (!/403|Forbidden|Sign in to confirm|not available/i.test(e.message)) throw e
    }
  }
  throw lastErr
}

/** 转单声道 Opus 32kbps，先写临时文件再改名 */
async function transcode(rawPath, outPath) {
  const tmp = `${outPath}.part.opus`
  await rmQuiet(tmp)
  await run(FFMPEG, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', rawPath,
    '-vn', '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', '32k',
    tmp,
  ], { timeout: 10 * 60 * 1000 })
  await fs.rename(tmp, outPath)
  const st = await fs.stat(outPath)
  return st.size
}

function parseVttTime(s) {
  const m = s.trim().match(/(\d+):(\d+):(\d+)\.(\d+)/)
  if (!m) return null
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000
}

function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const r = ms % 1000
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':') + `.${String(r).padStart(3, '0')}`
}

/**
 * YouTube 自动字幕是 rolling captions：
 *   - 正常滚动：第一行是「上一句」，末行是「上一句 + 本句新增」，
 *     紧挨着前面那条 10ms 提示也是「上一句」；用前缀差取新增部分即可。
 *   - 停顿后重开：空白 cue 之后会先给一条 10ms 提示，内容是「本句前半截」，
 *     下一块末行仍是「前半截 + 后半截」。此时前面的空白 cue 很长，
 *     要把前半截拼回来并把起点移到提示处，否则连播会把空白段重播一遍。
 */
export function parseAutoVtt(text) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/)
  const parsed = []
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
    const tl = lines.findIndex((l) => l.includes('-->'))
    if (tl < 0) continue
    const [a, b] = lines[tl].split('-->')
    const start = parseVttTime(a)
    const end = parseVttTime(b)
    if (start == null || end == null) continue
    const payload = lines.slice(tl + 1).filter((l) => !/^Kind:|^Language:|^WEBVTT/.test(l))
    parsed.push({ start, end, payload })
  }

  const toPlain = (line) => line.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  const tidy = (s) => s.replace(/\s+([,.!?;:])/g, '$1').replace(/\s+/g, ' ').trim()

  const out = []
  for (let idx = 0; idx < parsed.length; idx++) {
    const { start, end, payload } = parsed[idx]
    // 10ms 的占位 cue（滚动提示）丢掉，但留着给下一块判前缀 / 补句首
    if (end - start < 0.05) continue
    if (!payload.length) continue

    const full = toPlain(payload[payload.length - 1])
    const prev = payload.length > 1 ? toPlain(payload[0]) : ''
    const bridge = parsed[idx - 1]
    const hasBridge =
      bridge &&
      bridge.end - bridge.start <= 0.011 &&
      Math.abs(start - bridge.end) <= 0.011 &&
      bridge.payload.length === 1 &&
      !/<\d+:\d+:\d+\.\d+>/.test(bridge.payload[0])
    // 空白 cue 持续 > 0.4s 说明是停顿后重开，10ms 提示里是本句前半截；
    // 正常滚动前一条 10ms 提示只有 0.01s，里面是上一句。
    const prevBlank = idx >= 2 ? parsed[idx - 2] : null
    const afterPause =
      hasBridge && prevBlank && !prevBlank.payload.length && prevBlank.end - prevBlank.start > 0.4
    const bridgeText = hasBridge ? tidy(toPlain(bridge.payload[0]).replace(/^>>\s*/, '')) : ''

    let clean = full
    let cueStart = start
    if (prev && full.startsWith(prev)) {
      const suffix = full.slice(prev.length).trim()
      if (suffix) clean = suffix
    } else {
      const timed = payload.filter((l) => /<\d+:\d+:\d+\.\d+>/.test(l))
      if (timed.length) clean = toPlain(timed[timed.length - 1])
    }
    // 停顿后重开：第一行是本句前半截（10ms 提示），末行是后半截；
    // 前半截不能丢，拼回本句并把起点移到 10ms 提示处
    if (afterPause && bridgeText) {
      clean = tidy(`${bridgeText} ${clean}`)
      cueStart = bridge.start
    }
    // 中文行没有时间戳，过滤掉纯非 ASCII 的残留
    if (!clean || !/[\x20-\x7E]/.test(clean)) continue
    clean = tidy(clean)
    if (!clean) continue
    out.push({ start: cueStart, end, text: clean })
  }

  // 合并连续重复的句（自动字幕有时会重复上一句）
  const merged = []
  for (const cue of out) {
    const prev = merged[merged.length - 1]
    if (prev && prev.text === cue.text) {
      prev.end = Math.max(prev.end, cue.end)
      continue
    }
    merged.push({ ...cue })
  }
  return merged
}

function toSrt(cues) {
  return cues.map((c, i) =>
    `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n`,
  ).join('\n')
}

/** 下载英文字幕：优先 en-orig（原声），再 en，并转成 srt + json */
async function fetchSubtitles(url, workDir, id) {
  await fs.mkdir(workDir, { recursive: true })
  // 每次下载前清掉旧的 vtt/srt，避免把上一次的残留当成这次的结果
  const old = (await fs.readdir(workDir))
    .filter((f) => f.startsWith(`${id}.`) && /\.(vtt|srt)$/.test(f))
  for (const f of old) await rmQuiet(path.join(workDir, f))

  let lastErr
  for (const subLang of ['en-orig', 'en']) {
    try {
      // 先试手工字幕，再试自动字幕
      for (const auto of [false, true]) {
        const args = [
          '--no-warnings', '--no-playlist', '--skip-download',
          '--sub-langs', subLang, '--sub-format', 'vtt/srt',
          '-o', path.join(workDir, `${id}.%(lang)s.%(ext)s`),
        ]
        if (auto) args.push('--write-auto-subs')
        else args.push('--write-subs')
        args.push(url)
        // 429 是 YouTube 对翻译轨的限流，交给调用方稍后重试
        const { stderr } = await run(YT_DLP, args, { allowFail: true, timeout: 5 * 60 * 1000 })
        if (/HTTP Error 429/.test(stderr)) throw new Error('429')
        const files = (await fs.readdir(workDir))
          .filter((f) => f.startsWith(`${id}.`) && /\.(vtt|srt)$/.test(f))
        if (!files.length) continue
        const raw = await fs.readFile(path.join(workDir, files[0]), 'utf8')
        const rolling = files[0].endsWith('.srt') ? parseSrt(raw) : parseAutoVtt(raw)
        const cues = groupSentences(rolling)
        if (!cues.length) continue
        return {
          cues,
          srt: toSrt(cues),
          lang: subLang,
          auto,
        }
      }
    } catch (e) {
      lastErr = e
      if (e.message === '429') continue
    }
  }
  throw lastErr || new Error('没拿到英文字幕')
}

function parseSrt(text) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\s*\n/)
  const out = []
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean)
    const tl = lines.findIndex((l) => l.includes('-->'))
    if (tl < 0) continue
    const m = lines[tl].match(/(\d+):(\d+):(\d+)[.,](\d+)\s*-->\s*(\d+):(\d+):(\d+)[.,](\d+)/)
    if (!m) continue
    const start = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000
    const end = Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8]) / 1000
    const body = lines.slice(tl + 1).join(' ').trim()
    if (body) out.push({ start, end, text: body })
  }
  return out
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
