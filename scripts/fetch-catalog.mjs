#!/usr/bin/env node
/**
 * 批量抓取素材（可断点续传）
 *
 * 从 Elon Musk Archive 的目录 API 拉出条目清单，逐条调用 build-data.mjs
 * 里的 buildEntry 生成字幕 + 时间戳。状态写在 .cache/catalog-state.json，
 * 中断后重跑会自动跳过已完成的条目。
 *
 * 用法：
 *   npm run data:all                       # 访谈 + 主题演讲，只抓字幕
 *   npm run data:all -- --type=keynotes    # 只抓主题演讲
 *   npm run data:all -- --limit=20         # 先跑 20 条试试
 *   npm run data:all -- --langs=zh,fr      # 只抓这两种译文
 *   npm run data:all -- --audio            # 连音频一起下载
 *   npm run data:all -- --retry=3          # 失败重试次数
 *   npm run data:all -- --delay=2000       # 每条之间的间隔（毫秒）
 *   npm run data:all -- --concurrency=4    # 并发条数（源站无速率限制）
 *   npm run data:all -- --redo=failed      # 只重跑之前失败过的
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { ALL_LANGS, buildEntry, mergeIndex, readIndexEntries } from './build-data.mjs'

const API = 'https://elonmuskarchive.org'
const UA = 'Mozilla/5.0 (compatible; elon-on-repeat/0.2; personal study tool)'

const ROOT = path.resolve(import.meta.dirname, '..')
const CACHE_DIR = path.join(ROOT, '.cache')
const STATE_FILE = path.join(CACHE_DIR, 'catalog-state.json')

const DEFAULT_TYPES = ['interviews', 'keynotes']

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

// ---------------------------------------------------------------- args

function parseArgs(argv) {
  const opts = {
    types: DEFAULT_TYPES,
    limit: Infinity,
    delay: 1200,
    retry: 2,
    langs: ALL_LANGS,
    audio: false,
    redo: 'none', // none | failed | all
    concurrency: 4,
    ids: [],
  }
  for (const a of argv) {
    if (a.startsWith('--type=')) {
      opts.types = a.slice('--type='.length).split(',').map((s) => s.trim()).filter(Boolean)
    } else if (a.startsWith('--limit=')) {
      opts.limit = Number(a.slice('--limit='.length)) || Infinity
    } else if (a.startsWith('--delay=')) {
      opts.delay = Number(a.slice('--delay='.length)) || 0
    } else if (a.startsWith('--retry=')) {
      opts.retry = Number(a.slice('--retry='.length)) || 0
    } else if (a.startsWith('--langs=')) {
      opts.langs = a
        .slice('--langs='.length)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => ALL_LANGS.includes(s))
    } else if (a.startsWith('--redo=')) {
      opts.redo = a.slice('--redo='.length)
    } else if (a.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Number(a.slice('--concurrency='.length)) || 4)
    } else if (a === '--audio') {
      opts.audio = true
    } else if (!a.startsWith('--')) {
      opts.ids.push(a)
    }
  }
  return opts
}

// ---------------------------------------------------------------- state

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_FILE, 'utf8'))
  } catch {
    return {}
  }
}

async function writeState(state) {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), 'utf8')
}

// ---------------------------------------------------------------- catalog

async function getJson(url) {
  let lastErr
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } })
      // 5xx 是源站瞬时过载（并发抓久了会 504），退避后重试
      if (res.status >= 500) {
        throw new Error(`GET ${url} -> ${res.status}`)
      }
      if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
      return await res.json()
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
    }
  }
  throw lastErr
}

/** 目录清单：某几类条目的 id / 标题 / 日期 / 音源 / 时长 */
async function fetchCatalog(types) {
  const out = []
  for (const type of types) {
    const url =
      `${API}/agents/index?type=${encodeURIComponent(type)}` +
      `&fields=id,date,title,url,source,durationSec`
    const j = await getJson(url)
    for (const e of j.entries || []) {
      out.push({ ...e, type: type.replace(/s$/, '') })
    }
    log(`  · ${type}: ${j.entries?.length ?? 0} 条`)
  }
  return out
}

/** 有词级时间戳的条目 id —— 没有时间戳的条目做不了单句循环 */
async function fetchTimedIds(types) {
  const ids = new Set()
  const LIMIT = 100
  let offset = 0
  let total = Infinity
  while (offset < total) {
    const url =
      `${API}/agents/search?type=${encodeURIComponent(types.join(','))}` +
      `&has=timings&snippet=0&limit=${LIMIT}&offset=${offset}`
    const j = await getJson(url)
    total = j.total ?? 0
    const results = j.results || []
    if (!results.length) break
    for (const r of results) ids.add(r.id)
    offset += results.length
  }
  return ids
}

// ---------------------------------------------------------------- main

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  log('读取目录清单 ...')
  const manual = opts.ids.length > 0
  const catalog = manual
    ? opts.ids.map((id) => ({ id, type: 'manual', title: id, date: '' }))
    : await fetchCatalog(opts.types)

  // 手动指定 id 时不必查目录（省一次全量查询，也避开源站的 504）
  const timed = manual ? new Set() : await fetchTimedIds(opts.types)
  if (!manual) log(`  · 有词级时间戳：${timed.size} 条`)

  const state = await readState()
  const pending = catalog.filter((e) => {
    const st = state[e.id]
    if (!st) return true
    if (opts.redo === 'all') return true
    if (opts.redo === 'failed') return st.state !== 'done'
    return st.state !== 'done'
  })

  log(
    `待处理 ${pending.length} / ${catalog.length} 条` +
      (opts.limit !== Infinity ? `（本次最多 ${opts.limit} 条）` : ''),
  )

  const built = []
  let ok = 0
  let failed = 0
  const started = Date.now()

  // 源站标注「无速率限制」，所以可以并发。
  // 每条内部还会并发抓 6 个语言页，所以并发数不宜太大。
  const CONCURRENCY = opts.concurrency
  let cursor = 0
  let processed = 0

  const worker = async () => {
    for (;;) {
      if (ok + failed >= opts.limit) return
      const i = cursor++
      if (i >= pending.length) return
      const entry = pending[i]
      const id = entry.id

      // 没有词级时间戳就跳过：这种条目没法做单句定位
      if (timed.size && !timed.has(id)) {
        state[id] = { state: 'skipped', reason: '无词级时间戳', at: new Date().toISOString() }
        continue
      }

      let lastError = null
      for (let attempt = 0; attempt <= opts.retry; attempt++) {
        try {
          const payload = await buildEntry(id, {
            audio: opts.audio,
            langs: opts.langs,
          })
          built.push(payload)
          state[id] = { state: 'done', at: new Date().toISOString() }
          lastError = null
          ok++
          break
        } catch (e) {
          lastError = e
          if (attempt < opts.retry) {
            warn(`  重试 ${attempt + 1}/${opts.retry}：${e.message}`)
            await sleep(4000 * (attempt + 1))
          }
        }
      }

      if (lastError) {
        failed++
        state[id] = {
          state: 'failed',
          attempts: opts.retry + 1,
          error: lastError.message,
          at: new Date().toISOString(),
        }
        warn(`${id} 失败：${lastError.message}`)
      }

      processed++
      // 每完成一条就落一次状态，崩了也不丢进度
      await writeState(state)
      if (opts.delay > 0) await sleep(opts.delay)
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

  if (built.length) await mergeIndex(built)

  const mins = ((Date.now() - started) / 60000).toFixed(1)
  log(`\n完成：成功 ${ok}，失败 ${failed}，耗时 ${mins} 分钟`)
  const entries = await readIndexEntries()
  log(`索引现有 ${entries.length} 条`)
  if (failed) log('失败条目下次重跑会自动重试（状态在 .cache/catalog-state.json）')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
