#!/usr/bin/env node
/**
 * 素材生产管线
 *
 * 输入：Elon Musk Archive 的条目 id（如 spacex-2026-company-update）
 * 输出：public/data/{id}.json  +  public/data/{id}.opus
 *
 * 素材源是唯一需要替换的部分：下面 const API 与 parsePage / 时间戳分页
 * 这两块是冲着 Elon Musk Archive 的页面结构写的。要接别的源，
 * 只要产出同样形状的 {id}.json + {id}.opus，播放器端不用动一个字。
 *
 * 多语言：源语言 en，译文 zh / fr / de / ru / es。
 *   译文页 URL 是 /{lang}/video/{id}，页面结构与英文页完全一致：
 *   每个「播放按钮」是一个块，块内英文是一词一 <span>、译文是一句一 <span>，
 *   且每块的句数与英文切句结果一一对应 —— 所以「按块 + 句序」对齐可直接复用。
 *   播放按钮用 class 里的 select-text 识别（比本地化的 aria-label 稳）。
 *
 * 流程：
 *   1. 抓元数据 + 各语言页面，按块还原「逐句多语对照」
 *   2. 从 /agents/excerpt 分页拉词级时间戳，按 (word,tStart) 去重
 *      （分页边界按句外扩会重复计算，不去重会导致时间倒流）
 *   3. 英文句子词序 × 音频词流 做「允许跳过的贪心对齐」，算出每句起止
 *   4. yt-dlp 下载整段音频，ffmpeg 转 mono Opus
 *   5. 校验：句数一致、时间单调、全部句子有时间
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const exec = promisify(execFile)

export const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'public', 'data')
const CACHE_DIR = path.join(ROOT, '.cache')
const BIN_DIR = path.join(CACHE_DIR, 'bin')

const API = 'https://elonmuskarchive.org'
const UA = 'Mozilla/5.0 (compatible; elon-on-repeat/0.2; personal study tool)'

export const SRC_LANG = 'en'
export const ALL_LANGS = ['zh', 'fr', 'de', 'ru', 'es']

const OPUS_BITRATE = '24k'
const OPUS_SAMPLE_RATE = '48000'

// ---------------------------------------------------------------- utilities

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

/**
 * 带重试的 fetch。
 * 并发高时会出现瞬时的连接层失败（fetch failed / ECONNRESET），
 * 那种情况重试一次基本就过了。
 */
async function fetchWithRetry(url, tries = 4) {
  let lastErr
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } })
      // 5xx 是源站瞬时过载（并发抓久了会 504），退避后重试
      if (res.status >= 500) throw new Error(`GET ${url} -> ${res.status}`)
      return res
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)))
    }
  }
  throw lastErr
}

async function getText(url) {
  const res = await fetchWithRetry(url)
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  return res.text()
}

async function getJson(url) {
  const res = await fetchWithRetry(url)
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`)
  return res.json()
}

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')

/** 归一化用于词匹配：只留字母数字 */
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** 译文页 URL：/{lang}/video/{id} */
export const langUrl = (id, lang) =>
  lang === SRC_LANG ? `${API}/video/${id}` : `${API}/${lang}/video/${id}`

// ---------------------------------------------------------------- page parse

/**
 * 从页面里取出「块」（一个播放按钮 = 一个块），每块含若干句。
 * 英文块：每个词一个 <span>，需按句末标点拼回句子。
 * 译文块：每句一个 <span>。
 * 同时按 <div id="turn-N"> 分组，以便给每块挂上说话人。
 *
 * 播放按钮的识别特征是 class 里的 select-text —— aria-label 是本地化的
 * （Play from here / 从这里播放 / Lire à partir d'ici / ...），不稳定。
 */
function parsePage(html, isEnglish) {
  const parsed = parseTurnBlocks(html, isEnglish)
  if (parsed.blocks.length) return parsed
  // 降级：少数条目没有逐句播放按钮（纯音频条目），
  // 页面用 <p> 段落排版全文，这时按段落切。
  return parseParagraphs(html, isEnglish)
}

/**
 * 常规结构：<div id="turn-N"> 分块，块内是「播放按钮」，
 * 按钮内英文是一词一 <span>、译文是一句一 <span>。
 */
function parseTurnBlocks(html, isEnglish) {
  const turnMarks = [...html.matchAll(/<div id="turn-\d+">/g)].map((m) => m.index)
  const bounds = [...turnMarks, html.length]

  const blocks = []
  const blockSpeaker = []

  for (let t = 0; t < turnMarks.length; t++) {
    const chunk = html.slice(bounds[t], bounds[t + 1])
    const sp = chunk.match(
      /<div class="mb-1 text-sm font-semibold text-accent"><a[^>]*>([^<]+)<\/a>/,
    )
    const speaker = sp ? decode(sp[1]).trim() : null

    const re = /<button([^>]*)>([\s\S]*?)<\/button>/g
    let m
    while ((m = re.exec(chunk)) !== null) {
      if (!/\bselect-text\b/.test(m[1])) continue

      const inner = m[2]
      const spans = []
      const sre = /<span>([^<]+)<\/span>/g
      let s
      while ((s = sre.exec(inner)) !== null) {
        const x = decode(s[1]).trim()
        if (x) spans.push(x)
      }
      if (!spans.length) continue

      if (isEnglish) {
        const sentences = []
        let cur = []
        for (const tok of spans) {
          cur.push(tok)
          if (/[.!?]$/.test(tok)) {
            sentences.push(cur.join(' '))
            cur = []
          }
        }
        if (cur.length) sentences.push(cur.join(' '))
        blocks.push(sentences)
      } else {
        blocks.push(spans)
      }
      blockSpeaker.push(speaker)
    }
  }

  return { blocks, blockSpeaker }
}

/**
 * 降级结构：整篇正文是 <p> 段落，没有逐句播放按钮。
 * 段落就是「句」—— 英文页和译文页都保持整段，不做句内细分，
 * 这样两边粒度一致，块对块就能直接对齐。
 */
function parseParagraphs(html, isEnglish) {
  const ps = [...html.matchAll(/<p[^>]*>([^<]*)<\/p>/g)]
    .map((m) => decode(m[1]).trim())
    .filter(Boolean)

  const blocks = []
  const blockSpeaker = []
  for (const p of ps) {
    blocks.push([p])
    blockSpeaker.push(null)
  }
  return { blocks, blockSpeaker }
}

/**
 * 判断译文页是不是其实没翻译（返回的还是英文原文）。
 *
 * 未翻译时页面的结构跟英文页一模一样：块内是「一词一 span」，
 * 而真正的译文页是「一句一 span」。所以只要译文块的「句子数」明显
 * 多于英文块（也就是被按词切成了很多段），就说明拿到的是原文。
 * 同时用归一化后的文本重合度做二次确认。
 */
function looksUntranslated(transBlocks, enBlocks) {
  let compared = 0
  let identical = 0

  for (let i = 0; i < transBlocks.length && i < enBlocks.length; i++) {
    const t = transBlocks[i]
    const e = enBlocks[i]
    if (!t.length || !e.length) continue
    // 真正的译文：句子数与英文一致，且内容是另一门语言
    if (t.length === e.length) {
      compared++
      if (norm(t.join(' ')) === norm(e.join(' '))) identical++
      continue
    }
    // 句数对不上：如果译文块的文本整体等于英文原文，就是没翻译
    compared++
    if (norm(t.join(' ')) === norm(e.join(' '))) identical++
  }

  if (!compared) return false
  return identical / compared > 0.8
}

// ---------------------------------------------------------------- metadata

/** 取条目元信息（标题 / 日期 / 音源 / 时长 / 全文长度） */
async function fetchMeta(id) {
  // excerpt 的首个响应就带全部元信息，省一次整篇 transcript 的下载
  try {
    const j = await getJson(`${API}/agents/excerpt?id=${id}&from=0&to=1&timestamps=1`)
    return {
      title: j.title || id,
      date: j.date || '',
      sourceUrl: j.source || j.embedUrl || null,
      durationSec: j.durationSec ?? null,
      textLength: j.textLength ?? 0,
      hasTimings: !!j.hasTimings,
    }
  } catch (e) {
    warn(`元数据回退到 transcript API：${e.message}`)
    const j = await getJson(`${API}/agents/transcript/${id}`)
    return {
      title: j.title || id,
      date: j.date || '',
      sourceUrl: j.source || j.url || j.embedUrl || null,
      durationSec: j.durationSec ?? null,
      textLength: (j.text || '').length,
      hasTimings: true,
    }
  }
}

// ---------------------------------------------------------------- word timing

/**
 * 分页拉全篇词级时间戳。
 * 边界会按句子外扩，所以按 (word, 四舍五入的 start) 去重。
 */
async function fetchWordTimings(id, textLength) {
  const raw = []
  let offset = 0
  let guard = 0
  const PAGE = 3000

  while (offset < textLength && guard < 200) {
    const url = `${API}/agents/excerpt?id=${id}&from=${offset}&to=${offset + PAGE}&timestamps=1`
    const j = await getJson(url)
    if (!j.count || !j.excerpts?.length) break
    const ex = j.excerpts[0]
    if (ex.words) raw.push(...ex.words)
    if (ex.end <= offset) break
    offset = ex.end
    guard++
  }

  const seen = new Set()
  const words = []
  for (const w of raw) {
    const key = `${w.w}|${Math.round(w.s * 100)}`
    if (seen.has(key)) continue
    seen.add(key)
    words.push(w)
  }
  return { words, rawCount: raw.length }
}

/**
 * 从词级时间戳流切句。
 *
 * 少数条目的正文是坏的（同一段文字重复叠加、顺序错乱），
 * 但词级时间戳本身是干净的。这种情况下直接用词流重建句子，
 * 句子边界按句末标点切，说话人取该句内出现最多的那个。
 */
function sentencesFromWords(words) {
  const sentences = []
  let cur = []
  let curSpeaker = null
  const counts = new Map()

  const flush = () => {
    if (!cur.length) return
    let best = null
    let bestN = 0
    for (const [sp, n] of counts) {
      if (n > bestN) {
        best = sp
        bestN = n
      }
    }
    sentences.push({
      text: cur.map((w) => w.w).join(' '),
      speaker: best ?? curSpeaker,
      start: cur[0].s,
      end: cur[cur.length - 1].e,
    })
    cur = []
    curSpeaker = null
    counts.clear()
  }

  for (const w of words) {
    cur.push(w)
    if (w.speaker) {
      curSpeaker = w.speaker
      counts.set(w.speaker, (counts.get(w.speaker) ?? 0) + 1)
    }
    if (/[.!?]$/.test(w.w)) flush()
  }
  flush()

  return sentences
}

/**
 * 英文句子（词序）× 音频词流：允许跳过最多 MAX_SKIP 个词/音频词的贪心对齐。
 * 返回 tokenIndex -> audioWordIndex 的映射。
 */
const MAX_SKIP = 3

function alignTokens(tokens, words) {
  const hits = new Map()
  let ai = 0
  let orphans = 0

  for (let k = 0; k < tokens.length; k++) {
    let found = -1
    let foundK = k

    outer: for (let skipTok = 0; skipTok <= MAX_SKIP; skipTok++) {
      for (let skipAudio = 0; skipAudio <= MAX_SKIP; skipAudio++) {
        const k2 = k + skipTok
        const a2 = ai + skipAudio
        if (k2 >= tokens.length || a2 >= words.length) continue
        if (norm(words[a2].w) === tokens[k2]) {
          found = a2
          foundK = k2
          break outer
        }
      }
    }

    if (found >= 0) {
      hits.set(foundK, found)
      ai = found + 1
      k = foundK
    } else {
      orphans++
    }
  }
  return { hits, orphans }
}

// ---------------------------------------------------------------- sentence timing

/**
 * 把句子与音频词流对齐，产出 [{ start, end }]。
 * 无匹配的句子用邻居插值，避免出现空洞。
 */
function computeSentenceTimes(blocks, words) {
  const sentences = []
  for (const block of blocks) for (const s of block) sentences.push(s)

  // 展开成 token 序列，记录每句 token 起点
  const tokens = []
  const starts = []
  for (const s of sentences) {
    starts.push(tokens.length)
    for (const t of s.split(/\s+/)) {
      const n = norm(t)
      if (n) tokens.push(n)
    }
  }

  const { hits, orphans } = alignTokens(tokens, words)

  const times = sentences.map(() => null)
  for (let i = 0; i < sentences.length; i++) {
    const from = starts[i]
    const to = i + 1 < sentences.length ? starts[i + 1] - 1 : tokens.length - 1
    let min = Infinity
    let max = -Infinity
    for (let k = from; k <= to; k++) {
      const a = hits.get(k)
      if (a === undefined) continue
      if (a < min) min = a
      if (a > max) max = a
    }
    if (min !== Infinity) times[i] = { start: words[min].s, end: words[max].e }
  }

  // 插值补齐
  let filled = 0
  for (let i = 0; i < times.length; i++) {
    if (times[i]) continue
    let prev = -1
    for (let j = i - 1; j >= 0; j--) if (times[j]) { prev = j; break }
    let next = -1
    for (let j = i + 1; j < times.length; j++) if (times[j]) { next = j; break }
    if (prev < 0 || next < 0) continue
    const a = times[prev]
    const b = times[next]
    const step = (b.start - a.end) / (next - prev)
    times[i] = {
      start: a.end + step * (i - prev - 1) * 0.9,
      end: a.end + step * (i - prev) * 0.9,
    }
    filled++
  }

  return { sentences, times, orphans, interpolated: filled, tokenCount: tokens.length }
}

// ---------------------------------------------------------------- audio

async function ensureTool(name, downloader) {
  try {
    await exec(name, ['-version'])
    return name
  } catch {
    /* not on PATH */
  }
  const local = path.join(BIN_DIR, process.platform === 'win32' ? `${name}.exe` : name)
  try {
    await fs.access(local)
    return local
  } catch {
    /* not cached */
  }
  await fs.mkdir(BIN_DIR, { recursive: true })
  log(`  · 下载 ${name} ...`)
  await downloader(local)
  return local
}

export async function ensureYtDlp() {
  // 1. 已有缓存（本机 $TEMP 或 .cache/bin）
  const cached = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
  try {
    await fs.access(cached)
    return cached
  } catch {
    /* continue */
  }
  const tempCached = path.join(os.tmpdir(), 'ema_ytdlp', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
  try {
    await fs.access(tempCached)
    await fs.mkdir(BIN_DIR, { recursive: true })
    await fs.copyFile(tempCached, cached)
    if (process.platform !== 'win32') await fs.chmod(cached, 0o755)
    log(`  · 复用已缓存的 yt-dlp`)
    return cached
  } catch {
    /* continue */
  }

  await fs.mkdir(BIN_DIR, { recursive: true })
  const url =
    process.platform === 'win32'
      ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
      : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'

  log(`  · 下载 yt-dlp ...`)
  // fetch 在部分网络下会失败，退回到 curl
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    await fs.writeFile(cached, Buffer.from(await res.arrayBuffer()))
  } catch (e) {
    log(`    (fetch 失败：${e.message}，改用 curl)`)
    await exec('curl', ['-L', '--fail', '-s', '-o', cached, url])
  }
  if (process.platform !== 'win32') await fs.chmod(cached, 0o755)
  return cached
}

export async function ensureFfmpeg() {
  return ensureTool('ffmpeg', async () => {
    throw new Error('未找到 ffmpeg，请先安装并加入 PATH')
  })
}

/**
 * 转码成播放用的单声道 Opus。
 * 参数跟 build-data 的下载管线保持一致，产物形状完全一样。
 */
async function downloadAudio(ytDlp, sourceUrl, destWav) {
  const args = [
    '--no-warnings',
    '--no-playlist',
    '-f',
    'bestaudio/best',
    '-x',
    '--audio-format',
    'wav',
    '--postprocessor-args',
    'ExtractAudio:-ac 1',
    '-o',
    destWav.replace(/\.wav$/, '.%(ext)s'),
    sourceUrl,
  ]
  await exec(ytDlp, args, { maxBuffer: 32 * 1024 * 1024 })
  // yt-dlp 用 -x 后输出名可能带 .wav，找一下
  const dir = path.dirname(destWav)
  const files = await fs.readdir(dir)
  const hit = files.find((f) => f === path.basename(destWav))
  if (!hit) throw new Error('音频下载后未找到文件')
  return path.join(dir, hit)
}

export async function transcode(ffmpeg, wavPath, opusPath) {
  await exec(ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    wavPath,
    '-ac',
    '1',
    '-ar',
    String(OPUS_SAMPLE_RATE),
    '-c:a',
    'libopus',
    '-b:a',
    OPUS_BITRATE,
    '-application',
    'voip',
    opusPath,
  ])
  const st = await fs.stat(opusPath)
  return st.size
}

// ---------------------------------------------------------------- main

/**
 * 抓取并生成一个条目。
 * @param {string} id
 * @param {{audio?: boolean, langs?: string[], force?: boolean}} opts
 */
export async function buildEntry(id, opts = {}) {
  const langs = opts.langs ?? ALL_LANGS
  log(`\n=== ${id}`)

  // 1. 条目元数据
  const meta = await fetchMeta(id)
  const title = meta.title
  const date = meta.date
  const sourceUrl = meta.sourceUrl
  log(`  · ${title} (${date})`)

  // 2. 各语言页面（英文源 + 译文），并发抓
  const wantLangs = [SRC_LANG, ...langs.filter((l) => l !== SRC_LANG)]
  const pages = await Promise.all(
    wantLangs.map(async (lang) => {
      try {
        const html = await getText(langUrl(id, lang))
        return { lang, parsed: parsePage(html, lang === SRC_LANG), ok: true }
      } catch (e) {
        warn(`${lang} 页抓取失败：${e.message}`)
        return { lang, parsed: null, ok: false }
      }
    }),
  )

  const enPage = pages.find((p) => p.lang === SRC_LANG)
  if (!enPage?.parsed?.blocks.length) throw new Error('英文页面解析失败（结构可能已变）')
  const enBlocks = enPage.parsed.blocks
  const blockSpeaker = enPage.parsed.blockSpeaker

  const enCount = enBlocks.reduce((n, b) => n + b.length, 0)
  log(`  · 英文 ${enBlocks.length} 块 / ${enCount} 句`)

  // 译文与英文按块 + 句序对齐。
  // 块数不同就整体丢弃该语言；块数相同但个别块句数不同，
  // 则只丢弃那些对不上的块，其余块照常映射（句子级粒度对齐）。
  const translations = []
  for (const p of pages) {
    if (p.lang === SRC_LANG || !p.parsed) continue
    const tb = p.parsed.blocks

    // 有些译文页其实没翻译，返回的还是英文原文（词级 span）。
    // 这种情况该语言等于没有译文，直接丢弃。
    if (looksUntranslated(tb, enBlocks)) {
      warn(`${p.lang} 页返回的是英文原文（未翻译），该语言本次丢弃`)
      continue
    }

    if (tb.length !== enBlocks.length) {
      warn(`${p.lang} 块数不一致（${tb.length} vs ${enBlocks.length}），该语言本次丢弃`)
      continue
    }
    let badBlocks = 0
    const kept = []
    for (let i = 0; i < tb.length; i++) {
      if (tb[i].length === enBlocks[i].length) {
        kept.push(tb[i])
      } else {
        badBlocks++
        kept.push(null) // 该块用占位，保证与英文块一一对应
      }
    }
    if (badBlocks) {
      warn(`${p.lang} ${badBlocks}/${tb.length} 块句数不一致，这些块将留空`)
    }
    translations.push({ lang: p.lang, blocks: kept })
    log(
      `  · ${p.lang} ${tb.length} 块 / ${tb.reduce((n, b) => n + b.length, 0)} 句` +
        (badBlocks ? `（${badBlocks} 块不匹配）` : ' ✓'),
    )
  }

  // 3. 词级时间戳
  const { words, rawCount } = await fetchWordTimings(id, meta.textLength)
  log(`  · 词级时间戳 ${words.length} 个（原始 ${rawCount}，去重 ${rawCount - words.length}）`)
  if (!words.length) throw new Error('未取到词级时间戳')

  // 4. 对齐算时间
  let { times, orphans, interpolated, tokenCount } = computeSentenceTimes(enBlocks, words)
  const matchRate = tokenCount ? 1 - orphans / tokenCount : 0
  log(
    `  · 对齐：token ${tokenCount}，失配 ${orphans}（${(100 * matchRate).toFixed(1)}%），插值 ${interpolated}`,
  )

  // 4.5 兜底：正文坏掉时（少数条目的正文是重复叠加的乱序文本），
  // 对齐会大面积失配，但词级时间戳本身是干净的。
  // 这种情况下直接用词流重建句子 —— 词流自带起止时间，不需要再对齐。
  const wordSents = sentencesFromWords(words)
  if (matchRate < 0.75 && wordSents.length > 0) {
    warn(`对齐失配 ${(100 * (1 - matchRate)).toFixed(0)}%，改用词级时间戳重建（${wordSents.length} 句）`)
    times = wordSents.map((s) => ({ start: s.start, end: s.end }))
    enBlocks.splice(0, enBlocks.length, ...wordSents.map((s) => [s.text]))
    blockSpeaker.splice(0, blockSpeaker.length, ...wordSents.map((s) => s.speaker))
    translations.length = 0 // 译文块结构已变，无法再对齐
    orphans = 0
    interpolated = 0
  }

  // 5. 拍平为句表
  // 英文块的句数是基准；译文按块 + 块内句序一一对应，
  // 对不上的块用 null 占位，摊平后该段译文为空字符串
  const flatEn = []
  const blockIndex = []
  for (let bi = 0; bi < enBlocks.length; bi++) {
    for (let si = 0; si < enBlocks[bi].length; si++) {
      blockIndex.push(bi)
      flatEn.push(enBlocks[bi][si])
    }
  }
  const flatTr = {}
  for (const t of translations) {
    const out = []
    for (let bi = 0; bi < enBlocks.length; bi++) {
      const blk = t.blocks[bi]
      for (let si = 0; si < enBlocks[bi].length; si++) {
        out.push(blk ? blk[si] ?? '' : '')
      }
    }
    flatTr[t.lang] = out
  }

  const items = []
  for (let i = 0; i < flatEn.length; i++) {
    const t = times[i]
    if (!t) continue
    const tr = {}
    for (const l of Object.keys(flatTr)) {
      const v = flatTr[l][i]
      if (v) tr[l] = v
    }
    items.push({
      i: items.length,
      start: Math.round(t.start * 100) / 100,
      end: Math.round(t.end * 100) / 100,
      en: flatEn[i],
      tr,
      speaker: blockSpeaker[blockIndex[i]] || null,
    })
  }

  const languages = [SRC_LANG, ...Object.keys(flatTr)]

  // 5.5 单调化时间戳
  //
  // 少数条目的词级时间戳会有小幅回退（同一个词被记了两次不同的时间，
  // 或相邻词顺序颠倒），导致句子的 start/end 倒流 —— 播放器里会表现为
  // 跳回去重播。这里强制保证：start 单调不减，且每句 end > start。
  let fixed = 0
  for (let i = 0; i < items.length; i++) {
    const s = items[i]
    const prev = i > 0 ? items[i - 1] : null

    if (s.end < s.start) {
      s.end = s.start
      fixed++
    }
    if (prev && s.start < prev.start) {
      s.start = prev.start
      fixed++
    }
    if (prev && s.end < prev.end) {
      s.end = Math.max(s.start, prev.end)
      fixed++
    }
    if (prev && s.start < prev.end) {
      // 与上一句重叠：往前推，但不越过上一句的 start
      s.start = Math.min(Math.max(prev.start, s.start), prev.end)
      if (s.end < s.start) s.end = s.start
      fixed++
    }
  }
  if (fixed) log(`  · 修正 ${fixed} 处时间戳`)

  // 5.6 兜底清洗
  //
  // 单调化之后仍可能残留极小的重叠（相邻句共用同一个词的时间点）。
  // 播放器按句切片，重叠会导致切出来的音频互相串味，所以这里再抹一遍：
  // 后一句的 start 至少等于前一句的 end。
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1]
    const cur = items[i]
    if (cur.start < prev.end) {
      cur.start = prev.end
      if (cur.end < cur.start) cur.end = cur.start
      fixed++
    }
  }
  if (fixed) log(`  · 修正后残留重叠已清理`)

  // 6. 校验
  const problems = []
  const totalSentences = flatEn.length
  if (items.length < totalSentences) problems.push(`${totalSentences - items.length} 句缺时间`)
  for (let i = 1; i < items.length; i++) {
    if (items[i].start < items[i - 1].start) {
      problems.push(`第 ${i} 句时间倒流`)
      break
    }
    if (items[i].start < items[i - 1].end - 0.5) {
      problems.push(`第 ${i} 句与上一句重叠`)
      break
    }
  }
  const audioEnd = words[words.length - 1].e
  if (items.length && items[items.length - 1].end > audioEnd + 1) {
    problems.push('末句超出音频时长')
  }
  if (problems.length) warn(`校验问题：${problems.join('；')}`)

  // 7. 音频
  let audioName = null
  let audioBytes = 0
  let durationSec = meta.durationSec ?? Math.round(audioEnd)

  const opusPath = path.join(OUT_DIR, `${id}.opus`)
  const opusExists = await fs.access(opusPath).then(() => true).catch(() => false)

  if (opusExists && !opts.force) {
    // 已转码过的音频直接复用（重跑译文不必再下载）
    audioName = `${id}.opus`
    audioBytes = (await fs.stat(opusPath)).size
    log(`  · 音频已存在，复用（${(audioBytes / 1048576).toFixed(2)} MB）`)
  } else if (opts.audio !== false && sourceUrl) {
    const ytDlp = await ensureYtDlp()
    const ffmpeg = await ensureFfmpeg()
    const workDir = path.join(CACHE_DIR, id)
    await fs.mkdir(workDir, { recursive: true })
    const wavPath = path.join(workDir, 'audio.wav')

    try {
      log(`  · 下载音频 ...`)
      await downloadAudio(ytDlp, sourceUrl, wavPath)
      audioBytes = await transcode(ffmpeg, wavPath, opusPath)
      audioName = `${id}.opus`
      log(`  · 音频 ${(audioBytes / 1048576).toFixed(2)} MB`)
      await fs.rm(wavPath, { force: true })
    } catch (e) {
      warn(`音频处理失败：${e.message}`)
    }
  } else if (!sourceUrl) {
    warn('该条目没有可下载的音源')
  }

  // 8. 落盘
  const payload = {
    id,
    title,
    date,
    sourceUrl: sourceUrl || null,
    audio: audioName,
    audioBytes,
    durationSec,
    languages,
    bilingual: languages.includes('zh'),
    sentenceCount: items.length,
    orphans,
    generatedAt: new Date().toISOString(),
    sentences: items,
  }

  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.writeFile(
    path.join(OUT_DIR, `${id}.json`),
    JSON.stringify(payload, null, 0),
    'utf8',
  )
  log(`  ✓ ${items.length} 句 · ${languages.join('/')}`)
  return payload
}

// ---------------------------------------------------------------- index

export function indexEntry(e) {
  return {
    id: e.id,
    title: e.title,
    date: e.date,
    audio: e.audio,
    audioBytes: e.audioBytes,
    durationSec: e.durationSec,
    sentenceCount: e.sentenceCount,
    languages: e.languages,
    bilingual: e.bilingual,
  }
}

export async function buildIndex(entries) {
  const index = {
    generatedAt: new Date().toISOString(),
    entries: entries.map(indexEntry),
  }
  await fs.mkdir(OUT_DIR, { recursive: true })
  await fs.writeFile(
    path.join(OUT_DIR, 'index.json'),
    JSON.stringify(index, null, 2),
    'utf8',
  )
}

/** 读取已有索引条目（合并式写入用） */
export async function readIndexEntries() {
  try {
    const prev = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'index.json'), 'utf8'))
    return prev.entries || []
  } catch {
    return []
  }
}

/** 合并写入索引：只更新本次生成的条目，其它保留 */
export async function mergeIndex(built) {
  const existing = await readIndexEntries()
  const byId = new Map(existing.map((e) => [e.id, e]))
  for (const e of built) byId.set(e.id, indexEntry(e))
  const entries = [...byId.values()].sort((a, b) => (a.date < b.date ? 1 : -1))
  await buildIndex(entries)
  return entries
}

// ---------------------------------------------------------------- cli

function parseArgs(argv) {
  const opts = { ids: [], audio: true, langs: ALL_LANGS, force: false }
  for (const a of argv) {
    if (a.startsWith('--no-audio')) opts.audio = false
    else if (a.startsWith('--force')) opts.force = true
    else if (a.startsWith('--langs=')) {
      opts.langs = a
        .slice('--langs='.length)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => ALL_LANGS.includes(s))
    } else if (!a.startsWith('--')) opts.ids.push(a)
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.ids.length) {
    console.error('用法: node scripts/build-data.mjs <id...> [--no-audio] [--langs=zh,fr] [--force]')
    process.exit(1)
  }

  await fs.mkdir(OUT_DIR, { recursive: true })

  const built = []
  for (const id of opts.ids) {
    try {
      built.push(await buildEntry(id, { audio: opts.audio, langs: opts.langs, force: opts.force }))
    } catch (e) {
      warn(`${id} 失败：${e.message}`)
    }
  }

  await mergeIndex(built)

  log('\n完成：')
  for (const e of built) {
    log(
      `  ${e.id}: ${e.sentenceCount} 句 · ${e.languages.join('/')} ${
        e.audio ? `${(e.audioBytes / 1048576).toFixed(2)}MB` : '无音频'
      }`,
    )
  }
}

// 直接运行时才跑 CLI；被 import 时只导出函数
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
