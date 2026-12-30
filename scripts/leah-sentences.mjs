#!/usr/bin/env node
/**
 * 把 leah-english/<id>.en.json 的滚动字幕 cues 重组为「完整句」。
 *
 * YouTube 自动字幕是 rolling captions，每 ~2.5s 滚一屏，绝大多数句号落在
 * cue 中间（如 "right now. I'm just walking along this"），所以必须先在 cue
 * 内部按字符位置插值，得到带时间戳的词流，再按句末标点切分，并把过短的
 * 句子向前合并，避免单独循环 "City." / "Oh my god," 这类碎片。
 *
 * 用法：
 *   import { groupSentences, toSentenceCues } from './leah-sentences.mjs'
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '..')
const LEAH_DIR = path.join(ROOT, 'leah-english')

const ABBR =
  /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|e\.g|i\.e|U\.S|U\.K|a\.m|p\.m|No)\.$/i

/** 句末标点：. ! ? 及其后可能跟的引号 / 右括号 */
const END_PUNCT = /[.!?]["'”’)\]]*$/

const DEFAULTS = {
  minWords: 6,     // 不足 6 词的「句子」与前一句合并
  maxWords: 45,    // 漏标点导致超长时，按词数上限兜底拆分
  minDur: 1.0,     // 过短片段（含停顿极短）也合并
  tailPad: 0.08,   // 句尾留一点余量，避免吃掉尾音
}

function isSentenceEnd(token) {
  const t = token.trim()
  return END_PUNCT.test(t) && !ABBR.test(t) && !/\d\.\d$/.test(t)
}

function wordCount(s) {
  return s.trim().split(/\s+/).filter(Boolean).length
}

function tidy(s) {
  return s
    .replace(/^&gt;&gt;\s*/, '')
    .replace(/^>>\s*/, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 把 cue 列表还原成带插值时间戳的词流 */
function buildWordStream(cues) {
  const words = []
  for (const c of cues) {
    const text = tidy(c.text)
    if (!text) continue
    const ws = text.split(/\s+/)
    const span = Math.max(0, c.end - c.start)
    for (let i = 0; i < ws.length; i++) {
      words.push({
        w: ws[i],
        t: c.start + (span * i) / ws.length,
        tEnd: c.start + (span * (i + 1)) / ws.length,
      })
    }
  }
  return words
}

/**
 * 按句末标点分组滚动字幕；短句向前合并；超长句按 maxWords 兜底切分。
 * 返回 [{ start, end, text }]
 */
export function groupSentences(cues, opts = {}) {
  const { minWords, maxWords, minDur, tailPad } = { ...DEFAULTS, ...opts }
  const words = buildWordStream(cues)
  if (!words.length) return []

  // 1) 按标点切出原始句（句号所在词 [t, tEnd] 的终点即切点）
  const raw = []
  let buf = []
  for (const x of words) {
    buf.push(x)
    if (isSentenceEnd(x.w) && buf.length >= minWords) {
      raw.push({
        start: buf[0].t,
        end: x.tEnd,
        text: tidy(buf.map((y) => y.w).join(' ')),
      })
      buf = []
    }
  }
  if (buf.length) {
    raw.push({
      start: buf[0].t,
      end: buf[buf.length - 1].tEnd,
      text: tidy(buf.map((y) => y.w).join(' ')),
    })
  }

  // 2) 漏标点导致异常长时按词数兜底切分，保持时间比例
  const bounded = []
  for (const s of raw) {
    const ws = s.text.split(/\s+/)
    if (ws.length <= maxWords) {
      bounded.push(s)
      continue
    }
    let i = 0
    while (i < ws.length) {
      const chunk = ws.slice(i, i + maxWords)
      const a = s.start + ((s.end - s.start) * i) / ws.length
      const b = s.start + ((s.end - s.start) * Math.min(i + maxWords, ws.length)) / ws.length
      bounded.push({ start: a, end: b, text: chunk.join(' ') })
      i += maxWords
    }
  }

  // 3) 太短（词数少或时长短）以及没有句末标点的残句，向前合并
  const merged = []
  for (const s of bounded) {
    const prev = merged[merged.length - 1]
    const shortSelf = wordCount(s.text) < minWords || s.end - s.start < minDur
    if (
      prev &&
      (wordCount(prev.text) < minWords ||
        !isSentenceEnd(prev.text.split(/\s+/).at(-1) || '') ||
        shortSelf)
    ) {
      prev.text = tidy(`${prev.text} ${s.text}`)
      prev.end = s.end
    } else {
      merged.push({ ...s })
    }
  }

  // 4) 句尾留余量，并保证相邻句不倒退 / 不重叠
  for (let i = 0; i < merged.length; i++) {
    const s = merged[i]
    s.end = Math.min(
      Math.max(s.end + tailPad, s.start + 0.1),
      merged[i + 1]?.start ?? Number.POSITIVE_INFINITY,
    )
    s.start = Number(s.start.toFixed(3))
    s.end = Number(s.end.toFixed(3))
  }
  return merged
}

/** 给已有 leah-english/<id>.en.json 生成按句整理的 cues / srt */
export function toSentenceCues(sub, opts) {
  const cues = groupSentences(sub.cues, opts)
  return { ...sub, cues }
}

export function toSrt(cues) {
  const fmt = (sec) => {
    const ms = Math.max(0, Math.round(sec * 1000))
    const h = Math.floor(ms / 3600000)
    const m = Math.floor((ms % 3600000) / 60000)
    const s = Math.floor((ms % 60000) / 1000)
    const r = ms % 1000
    return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':') + `.${String(r).padStart(3, '0')}`
  }
  return cues.map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`).join('\n')
}

/** CLI：从缓存 VTT 或直接读 .en.json 离线重建按句字幕 */
export async function rebuild({ fromCache = false, only = null } = {}) {
  const manifest = JSON.parse(await fs.readFile(path.join(LEAH_DIR, 'index.json'), 'utf8'))
  const { parseAutoVtt } = fromCache ? await import('./leah-download.mjs') : {}
  let changed = 0
  for (const item of manifest) {
    if (only && !only.includes(item.id)) continue
    const jp = path.join(LEAH_DIR, `${item.id}.en.json`)
    const sp = path.join(LEAH_DIR, `${item.id}.en.srt`)
    const sub = JSON.parse(await fs.readFile(jp, 'utf8'))
    let sourceCues = sub.cues
    if (fromCache) {
      const cacheDir = path.join(ROOT, '.cache', 'leah', `${item.id}-subs`)
      const files = await fs.readdir(cacheDir)
      const vtt = files.find((f) => f.endsWith('.vtt'))
      if (vtt) {
        const raw = await fs.readFile(path.join(cacheDir, vtt), 'utf8')
        sourceCues = parseAutoVtt(raw)
      }
    }
    const cues = groupSentences(sourceCues)
    await fs.writeFile(jp, JSON.stringify({ ...sub, cues }, null, 2), 'utf8')
    await fs.writeFile(sp, toSrt(cues), 'utf8')
    item.cues = cues.length
    console.log(`✓ ${item.id}: ${sourceCues.length} -> ${cues.length} 句`)
    changed++
  }
  if (changed) {
    await fs.writeFile(path.join(LEAH_DIR, 'index.json'), JSON.stringify(manifest, null, 2), 'utf8')
  }
  return changed
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2)
  const fromCache = args.includes('--from-cache')
  const onlyArg = args.find((a) => a.startsWith('--only='))
  const only = onlyArg ? onlyArg.slice(7).split(',') : null
  rebuild({ fromCache, only }).catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
