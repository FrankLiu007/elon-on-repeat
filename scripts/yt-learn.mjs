#!/usr/bin/env node
/**
 * 任意 YouTube 英语视频 → 学习资料。
 *
 * 产物写在 study/<videoId>/（不入库）：
 *   audio.opus                 单声道 Opus（--no-audio 时跳过）
 *   subtitles.en.vtt|.srt      原始字幕
 *   sentences.en.json          按完整句整理的英文字幕
 *   sentences.en.srt
 *   sentences.<lang>.json      与英文句对齐的译文数组
 *   sentences.en-<lang>.srt    双语字幕
 *   study.md                   逐句学习资料
 *   track.json                 播放器素材（id = yt-<videoId>）
 *
 * 缓存：.cache/yt-learn/<videoId>/
 * 已有产物会跳过，可重复运行补齐缺失阶段。
 *
 * 用法：
 *   node scripts/yt-learn.mjs "<url>" --lang=zh
 *   node scripts/yt-learn.mjs "<url>" --no-audio --skip-translate
 *   node scripts/yt-learn.mjs "<url>" --sync          # 完成后导入播放器
 *   node scripts/yt-learn.mjs "<url>" --no-sync       # 只生成学习资料（默认）
 */

import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { groupSentences, toSrt as sentencesToSrt } from './leah-sentences.mjs'
import {
  TRANS_LANGS,
  downloadAudio,
  fetchSubtitles,
  fmtSrtTime,
  getVideoInfo,
  parseVideoId,
  transcode,
  watchUrl,
} from './yt-core.mjs'
import { languageLabel, translateSentences } from './yt-translate.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const STUDY_ROOT = path.join(ROOT, 'study')
const CACHE_ROOT = path.join(ROOT, '.cache', 'yt-learn')
const LEAH_DIR = path.join(ROOT, 'leah-english')

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function parseArgs(argv) {
  const opts = {
    input: null,
    lang: 'zh',
    sourceLang: 'en',
    noAudio: false,
    skipTranslate: false,
    sync: false,
    force: false,
  }
  for (const a of argv) {
    if (a === '--no-audio') opts.noAudio = true
    else if (a === '--skip-translate') opts.skipTranslate = true
    else if (a === '--sync') opts.sync = true
    else if (a === '--no-sync') opts.sync = false
    else if (a === '--force') opts.force = true
    else if (a.startsWith('--lang=')) opts.lang = a.slice(7).trim() || 'zh'
    else if (a.startsWith('--source-lang=')) opts.sourceLang = a.slice(14).trim() || 'en'
    else if (!a.startsWith('-') && !opts.input) opts.input = a
  }
  return opts
}

export function formatUploadDate(raw) {
  if (!raw || String(raw).length !== 8) return ''
  const s = String(raw)
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

export function formatDuration(sec) {
  if (sec == null || !Number.isFinite(sec)) return 'unknown'
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

export function toBilingualSrt(cues, translations) {
  return cues.map((c, i) => {
    const tr = translations?.[i] ? `\n${translations[i]}` : ''
    return `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}${tr}\n`
  }).join('\n')
}

export function buildStudyMd({ title, url, duration, lang, cues, translations }) {
  const lines = [
    `# ${title}`,
    '',
    `- URL: ${url}`,
    `- Duration: ${formatDuration(duration)}`,
    `- Sentences: ${cues.length}`,
    `- Translation: ${lang} (${languageLabel(lang)})`,
    '',
  ]
  cues.forEach((c, i) => {
    const start = formatDuration(c.start)
    const end = formatDuration(c.end)
    lines.push(`## ${i + 1}. ${start}–${end}`)
    lines.push('')
    lines.push(`EN: ${c.text}`)
    if (translations?.[i]) lines.push(`${lang.toUpperCase()}: ${translations[i]}`)
    lines.push('')
  })
  return lines.join('\n')
}

export function buildTrack({ videoId, title, date, sourceUrl, audioFile, audioBytes, durationSec, lang, cues, translations }) {
  const hasTr = Array.isArray(translations) && translations.length === cues.length
  const playerLang = hasTr && TRANS_LANGS.includes(lang) ? lang : null
  const languages = playerLang ? ['en', playerLang] : ['en']
  const sentences = cues.map((c, i) => {
    const item = {
      i,
      start: Number(c.start.toFixed(3)),
      end: Number(c.end.toFixed(3)),
      en: c.text,
      speaker: null,
    }
    if (hasTr && translations[i]) item.tr = { [lang]: translations[i] }
    return item
  })
  return {
    id: `yt-${videoId}`,
    title,
    date,
    sourceUrl,
    audio: audioFile,
    ytId: videoId,
    audioBytes: audioBytes ?? 0,
    durationSec: durationSec ?? null,
    languages,
    bilingual: languages.includes('zh'),
    sentenceCount: sentences.length,
    orphans: 0,
    sentences,
  }
}

async function readJson(p) {
  return JSON.parse(await fs.readFile(p, 'utf8'))
}

async function writeJson(p, value) {
  await fs.writeFile(p, JSON.stringify(value, null, 2), 'utf8')
}

async function copyIfMissing(src, dst, force) {
  if (!existsSync(src)) return false
  if (!force && existsSync(dst)) return true
  await fs.copyFile(src, dst)
  return true
}

async function seedFromLeah(videoId, outDir, force) {
  const jsonSrc = path.join(LEAH_DIR, `${videoId}.en.json`)
  const opusSrc = path.join(LEAH_DIR, `${videoId}.opus`)
  const srtSrc = path.join(LEAH_DIR, `${videoId}.en.srt`)
  if (!existsSync(jsonSrc)) return false
  await copyIfMissing(jsonSrc, path.join(outDir, 'sentences.en.json'), force)
  await copyIfMissing(srtSrc, path.join(outDir, 'sentences.en.srt'), force)
  await copyIfMissing(opusSrc, path.join(outDir, 'audio.opus'), force)
  return true
}

async function ensureAudio(url, videoId, outDir, cacheDir, force) {
  const opusPath = path.join(outDir, 'audio.opus')
  if (!force && existsSync(opusPath)) {
    return (await fs.stat(opusPath)).size
  }
  const workDir = path.join(cacheDir, 'audio')
  const raw = await downloadAudio(url, workDir)
  return transcode(raw, opusPath)
}

async function ensureSubtitles(url, videoId, outDir, cacheDir, sourceLang, force) {
  const jsonPath = path.join(outDir, 'sentences.en.json')
  const srtPath = path.join(outDir, 'sentences.en.srt')
  if (!force && existsSync(jsonPath) && existsSync(srtPath)) {
    const sub = await readJson(jsonPath)
    if (Array.isArray(sub.cues) && sub.cues.length) return sub
  }

  let lastErr
  let subRes = null
  const workDir = path.join(cacheDir, 'subs')
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      subRes = await fetchSubtitles(url, workDir, videoId, { sourceLang })
      break
    } catch (e) {
      lastErr = e
      if (attempt === 4) throw e
      warn(`字幕第 ${attempt} 次失败：${e.message}，等待重试`)
      await sleep(4000 * attempt)
    }
  }
  if (!subRes) throw lastErr || new Error('没拿到英文字幕')

  const ext = subRes.rawExt || 'vtt'
  await fs.writeFile(path.join(outDir, `subtitles.en.${ext}`), subRes.raw, 'utf8')
  const cues = groupSentences(subRes.rolling?.length ? subRes.rolling : subRes.cues)
  const payload = {
    id: videoId,
    title: null,
    duration: null,
    uploadDate: null,
    lang: subRes.lang,
    auto: subRes.auto,
    cues,
  }
  await writeJson(jsonPath, payload)
  await fs.writeFile(srtPath, sentencesToSrt(cues), 'utf8')
  return payload
}

async function ensureTranslations(outDir, lang, cues, skipTranslate, force) {
  const trPath = path.join(outDir, `sentences.${lang}.json`)
  if (!force && existsSync(trPath)) {
    try {
      const existing = await readJson(trPath)
      if (Array.isArray(existing) && existing.length === cues.length && existing.every((x) => typeof x === 'string' && x.trim())) {
        return existing
      }
    } catch { /* 损坏则重译 */ }
  }
  if (skipTranslate) return null
  log(`翻译 ${cues.length} 句 → ${lang}（Claude CLI）...`)
  const translations = await translateSentences(
    cues.map((c) => c.text),
    lang,
    {
      onBatch: ({ n, total, size }) => log(`  批次 ${n}/${total}（${size} 句）`),
    },
  )
  await writeJson(trPath, translations)
  return translations
}

export async function runPipeline(opts) {
  const videoId = parseVideoId(opts.input)
  if (!videoId) throw new Error(`无法解析 YouTube 链接或视频 id：${opts.input}`)
  const url = watchUrl(videoId)
  const lang = opts.lang || 'zh'
  const outDir = path.join(STUDY_ROOT, videoId)
  const cacheDir = path.join(CACHE_ROOT, videoId)
  await fs.mkdir(outDir, { recursive: true })
  await fs.mkdir(cacheDir, { recursive: true })

  log(`视频 ${videoId}`)
  log(`产物目录 ${outDir}`)

  await seedFromLeah(videoId, outDir, opts.force)

  let info = { title: videoId, duration: null, upload_date: null }
  const existingSubPath = path.join(outDir, 'sentences.en.json')
  if (!opts.force && existsSync(existingSubPath)) {
    try {
      const existing = await readJson(existingSubPath)
      if (existing?.title) info.title = existing.title
      if (existing?.duration != null) info.duration = existing.duration
      if (existing?.uploadDate) info.upload_date = existing.uploadDate
    } catch { /* ignore */ }
  }
  if (opts.force || !info.title || info.title === videoId || info.duration == null) {
    try {
      info = await getVideoInfo(url)
    } catch (e) {
      warn(`元数据获取失败：${e.message}`)
    }
  }

  let audioBytes = 0
  const opusPath = path.join(outDir, 'audio.opus')
  if (!opts.noAudio) {
    try {
      audioBytes = await ensureAudio(url, videoId, outDir, cacheDir, opts.force)
      log(`音频 ${(audioBytes / 1048576).toFixed(2)}MB`)
    } catch (e) {
      warn(`音频下载失败：${e.message}（仍可用 YouTube 内嵌播放）`)
    }
  } else if (existsSync(opusPath)) {
    audioBytes = (await fs.stat(opusPath)).size
  }

  const sub = await ensureSubtitles(url, videoId, outDir, cacheDir, opts.sourceLang, opts.force)
  sub.title = info.title || sub.title || videoId
  sub.duration = info.duration ?? sub.duration ?? null
  sub.uploadDate = info.upload_date ?? sub.uploadDate ?? null
  await writeJson(path.join(outDir, 'sentences.en.json'), sub)
  await fs.writeFile(path.join(outDir, 'sentences.en.srt'), sentencesToSrt(sub.cues), 'utf8')
  log(`英文字幕 ${sub.cues.length} 句`)

  let translations = null
  try {
    translations = await ensureTranslations(outDir, lang, sub.cues, opts.skipTranslate, opts.force)
  } catch (e) {
    warn(`翻译失败：${e.message}`)
    warn('英文产物已保留。修好 Claude CLI 登录后重跑即可补译文，或加 --skip-translate。')
  }

  if (translations) {
    await fs.writeFile(
      path.join(outDir, `sentences.en-${lang}.srt`),
      toBilingualSrt(sub.cues, translations),
      'utf8',
    )
    log(`译文 ${translations.length} 句`)
  }

  const title = sub.title || videoId
  const date = formatUploadDate(sub.uploadDate)
  const audioFile = existsSync(opusPath) ? `yt-${videoId}.opus` : null
  await fs.writeFile(
    path.join(outDir, 'study.md'),
    buildStudyMd({
      title,
      url,
      duration: sub.duration,
      lang,
      cues: sub.cues,
      translations,
    }),
    'utf8',
  )
  const track = buildTrack({
    videoId,
    title,
    date,
    sourceUrl: url,
    audioFile,
    audioBytes: audioFile ? audioBytes : 0,
    durationSec: sub.duration,
    lang,
    cues: sub.cues,
    translations,
  })
  await writeJson(path.join(outDir, 'track.json'), track)
  await writeJson(path.join(outDir, 'meta.json'), {
    videoId,
    id: track.id,
    title,
    url,
    lang,
    sentences: sub.cues.length,
    translated: Boolean(translations),
    audio: Boolean(audioFile),
  })

  log(`学习资料 ${path.join(outDir, 'study.md')}`)
  log(`播放器素材 ${path.join(outDir, 'track.json')}`)

  if (opts.sync) {
    const { importStudy } = await import('./yt-learn-to-app.mjs')
    await importStudy({ id: track.id, push: false })
  }

  return { videoId, outDir, track, translations }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.input) {
    console.error('用法: node scripts/yt-learn.mjs <youtube-url-or-id> [--lang=zh] [--no-audio] [--skip-translate] [--no-sync] [--sync] [--force]')
    process.exit(1)
  }
  await runPipeline(opts)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
