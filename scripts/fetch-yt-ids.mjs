#!/usr/bin/env node
/**
 * 给每场素材补上 YouTube 视频 id。
 *
 * 背景：播放器要在「不下载音频」的前提下也能听 —— 改用 YouTube 内嵌播放器
 * （iframe）来播，句子时间戳继续沿用源站那套逐句时间戳。
 * 前提是每场素材能找到一个对应的 YouTube 视频。
 *
 * 视频 id 从源站条目的英文页里解析：
 *   1. 优先取页面里 <iframe src="...youtube...embed/VIDEO_ID"> 的那个
 *   2. 否则扫全文里出现的 youtube.com/watch?v= / youtu.be/ / shorts/ 链接
 *
 * 结果同时写进 public/data/<id>.json（字段 ytId）和 public/data/index.json，
 * 前端据此决定用本地音频还是 YouTube 内嵌。
 *
 * 用法：
 *   node scripts/fetch-yt-ids.mjs            # 只补缺失的
 *   node scripts/fetch-yt-ids.mjs --force    # 全部重抓
 *   node scripts/fetch-yt-ids.mjs --id=xxx   # 只处理某一场
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'public', 'data')
const CACHE_DIR = path.join(ROOT, '.cache')

const API = 'https://elonmuskarchive.org'
const UA = 'Mozilla/5.0 (compatible; elon-on-repeat/0.3; personal study tool)'

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/

async function fetchWithRetry(url, tries = 4) {
  let lastErr
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } })
      if (res.status >= 500) throw new Error(`GET ${url} -> ${res.status}`)
      return res
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 1200 * (i + 1)))
    }
  }
  throw lastErr
}

async function getText(url) {
  const res = await fetchWithRetry(url)
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  return res.text()
}

/**
 * 从页面 HTML 里解析出 YouTube 视频 id。
 * 优先用 iframe 的 embed 地址 —— 那就是源站自己拿来播的那个视频，
 * 跟源站的时间戳肯定对得上；扫全文得到的链接只是兜底。
 */
export function parseYtId(html) {
  const iframeIds = []
  for (const m of html.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi)) {
    const src = m[1]
    const mm = src.match(/(?:embed\/|watch\?v=|shorts\/|v\/)([A-Za-z0-9_-]{11})/)
    if (mm && /youtube|youtu\.be/i.test(src) && YT_ID_RE.test(mm[1])) {
      iframeIds.push(mm[1])
    }
  }
  if (iframeIds.length) return iframeIds[0]

  for (const m of html.matchAll(
    /(?:youtube\.com\/(?:embed\/|watch\?(?:[^\s"']*&)?v=|shorts\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g,
  )) {
    if (YT_ID_RE.test(m[1])) return m[1]
  }
  return null
}

/** 读写 .cache/yt-ids.json，避免重复抓源站 */
async function readCache() {
  try {
    return JSON.parse(await fs.readFile(path.join(CACHE_DIR, 'yt-ids.json'), 'utf8'))
  } catch {
    return {}
  }
}

async function writeCache(obj) {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  await fs.writeFile(
    path.join(CACHE_DIR, 'yt-ids.json'),
    JSON.stringify(obj, null, 2),
    'utf8',
  )
}

function parseArgs(argv) {
  const opts = { force: false, only: null, concurrency: 4 }
  for (const a of argv) {
    if (a === '--force') opts.force = true
    else if (a.startsWith('--id=')) opts.only = a.slice('--id='.length).trim()
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  const indexPath = path.join(OUT_DIR, 'index.json')
  const index = JSON.parse(await fs.readFile(indexPath, 'utf8'))
  const entries = index.entries ?? []
  if (!entries.length) {
    warn('index.json 里没有条目')
    return
  }

  const cache = await readCache()
  const targets = opts.only ? entries.filter((e) => e.id === opts.only) : entries
  if (!targets.length) {
    warn(`没找到 id=${opts.only}`)
    return
  }

  // 第一步：先从 sourceUrl 里直接解出视频 id —— 不用联网。
  // 239 场的 sourceUrl 就是 youtube.com/watch?v=XXX，跟 ytId 完全一致。
  // 重新抓过素材的条目会丢掉 ytId，靠这一步就能补回来。
  let fromUrl = 0
  for (const entry of entries) {
    try {
      const trackPath = path.join(OUT_DIR, `${entry.id}.json`)
      const track = JSON.parse(await fs.readFile(trackPath, 'utf8'))
      const m = (track.sourceUrl || '').match(/[?&]v=([A-Za-z0-9_-]{11})/)
      if (m && track.ytId !== m[1]) {
        track.ytId = m[1]
        await fs.writeFile(trackPath, JSON.stringify(track), 'utf8')
        entry.ytId = m[1]
        cache[entry.id] = m[1]
        fromUrl++
      }
    } catch {
      // 读不到就跳过，后面联网抓时再补
    }
  }
  if (fromUrl) log(`从 sourceUrl 直接补齐了 ${fromUrl} 场的视频 id`)

  log(`共 ${targets.length} 场要处理（并发 ${opts.concurrency}）`)

  let ok = 0
  let fail = 0
  let skipped = 0

  // 并发抓页面
  const queue = [...targets]
  const worker = async () => {
    for (;;) {
      const entry = queue.shift()
      if (!entry) return
      const id = entry.id
      try {
        // sourceUrl 里已经有 id 的不用再联网抓
        let ytId = opts.force ? null : cache[id]

        if (!ytId) {
          const trackPath = path.join(OUT_DIR, `${id}.json`)
          const track = JSON.parse(await fs.readFile(trackPath, 'utf8'))
          const m = (track.sourceUrl || '').match(/[?&]v=([A-Za-z0-9_-]{11})/)
          if (m) ytId = m[1]
        }

        if (!ytId) {
          const html = await getText(`${API}/video/${id}`)
          ytId = parseYtId(html)
          if (ytId) cache[id] = ytId
          await writeCache(cache)
        }

        if (!ytId) {
          warn(`${id}: 页面里没有 YouTube 视频`)
          fail++
          continue
        }

        // 写回 <id>.json
        const trackPath = path.join(OUT_DIR, `${id}.json`)
        const track = JSON.parse(await fs.readFile(trackPath, 'utf8'))
        if (track.ytId !== ytId) {
          track.ytId = ytId
          await fs.writeFile(trackPath, JSON.stringify(track), 'utf8')
        }

        ok++
        log(`✓ ${id} → ${ytId}`)
      } catch (e) {
        warn(`${id}: ${e.message}`)
        fail++
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, opts.concurrency) }, () => worker()),
  )

  // 索引里补 ytId
  for (const e of entries) {
    if (cache[e.id]) e.ytId = cache[e.id]
  }
  await fs.writeFile(indexPath, JSON.stringify(index, null, 2), 'utf8')

  log(`\n完成：成功 ${ok}，失败 ${fail}${skipped ? `，跳过 ${skipped}` : ''}`)
  const noYt = entries.filter((e) => !e.ytId)
  if (noYt.length) {
    log(`没有 YouTube id 的素材（${noYt.length} 场，只能靠本地音频）：`)
    for (const e of noYt) log(`  · ${e.id}`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
