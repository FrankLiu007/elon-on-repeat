#!/usr/bin/env node
/**
 * 用本机已登录的 Claude CLI 把英文字幕句子译成目标语言。
 *
 * 不引入 LLM SDK，也不读取 API Key —— 复用 `claude` 的本机登录态。
 * 按批调用，失败单独重试；输出必须是与输入等长的 JSON 字符串数组。
 *
 * 用法（模块）：
 *   import { translateSentences, validateTranslations, extractJsonArray } from './yt-translate.mjs'
 */

import { run } from './yt-core.mjs'

export const BATCH_SIZE = 30
export const BATCH_RETRIES = 2
export const CLAUDE_BIN = process.env.CLAUDE_BIN || 'claude'

const LANG_NAME = {
  zh: 'Simplified Chinese (简体中文)',
  fr: 'French',
  de: 'German',
  ru: 'Russian',
  es: 'Spanish',
}

export function languageLabel(lang) {
  const key = String(lang || 'zh').trim()
  return LANG_NAME[key] || key
}

/** 从模型输出里抽出 JSON 数组；允许包在 markdown 代码块或外层说明文字里 */
export function extractJsonArray(text) {
  const raw = String(text ?? '').trim()
  if (!raw) throw new Error('翻译输出为空')

  const unfence = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const tryParse = (s) => {
    const v = JSON.parse(s)
    if (!Array.isArray(v)) throw new Error('翻译输出不是 JSON 数组')
    return v
  }

  try {
    return tryParse(unfence)
  } catch { /* fall through */ }

  const start = unfence.indexOf('[')
  const end = unfence.lastIndexOf(']')
  if (start < 0 || end <= start) throw new Error('翻译输出里找不到 JSON 数组')
  return tryParse(unfence.slice(start, end + 1))
}

/** 校验译文：长度一致，每项都是非空字符串 */
export function validateTranslations(source, translated) {
  if (!Array.isArray(translated)) throw new Error('译文不是数组')
  if (translated.length !== source.length) {
    throw new Error(`译文条数 ${translated.length} 与原文 ${source.length} 不一致`)
  }
  return translated.map((item, i) => {
    if (typeof item !== 'string') throw new Error(`第 ${i} 条译文不是字符串`)
    const t = item.replace(/\s+/g, ' ').trim()
    if (!t) throw new Error(`第 ${i} 条译文为空`)
    return t
  })
}

function buildPrompt(sentences, lang) {
  const target = languageLabel(lang)
  const numbered = sentences.map((s, i) => `${i}\t${s}`).join('\n')
  return [
    `Translate each English sentence into ${target}.`,
    'Rules:',
    '- Output ONLY a JSON array of strings. No markdown, no commentary.',
    '- The array length MUST equal the number of input sentences.',
    '- Keep index order: item i is the translation of sentence i.',
    '- Do not rewrite, merge, split, add, or drop sentences.',
    '- Do not include the English original in the array.',
    '- Keep proper nouns readable; translate naturally for a language learner.',
    '',
    'Sentences (index, then TAB, then text):',
    numbered,
  ].join('\n')
}

function unwrapClaudeJson(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) throw new Error('Claude CLI 没有输出')
  try {
    const payload = JSON.parse(text)
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      if (payload.is_error) {
        const msg = payload.result || payload.error || 'Claude CLI 返回错误'
        if (/Not logged in|\/login/i.test(String(msg))) {
          throw new Error('Claude CLI 未登录：请先运行 claude 并完成 /login')
        }
        throw new Error(msg)
      }
      if (typeof payload.result === 'string') return payload.result
      if (Array.isArray(payload.result)) return JSON.stringify(payload.result)
      if (typeof payload.text === 'string') return payload.text
    }
    if (Array.isArray(payload)) return JSON.stringify(payload)
  } catch (e) {
    if (/Claude CLI/.test(e.message)) throw e
    // 不是 CLI 包装 JSON，当作纯文本继续抽数组
  }
  return text
}

async function invokeClaude(prompt, { timeout = 8 * 60 * 1000 } = {}) {
  const args = [
    '-p',
    '--output-format', 'json',
    '--no-session-persistence',
    '--tools', '',
  ]
  const { stdout, stderr, code } = await run(CLAUDE_BIN, args, {
    timeout,
    allowFail: true,
    stdin: prompt,
  })
  try {
    return unwrapClaudeJson(stdout)
  } catch (e) {
    if (/Not logged in|\/login/i.test(e.message) || /Not logged in|\/login/i.test(stdout)) {
      throw new Error('Claude CLI 未登录：请先运行 claude 并完成 /login')
    }
    if (code !== 0) {
      const tail = (stderr || stdout).trim().split('\n').filter(Boolean).pop()
      throw new Error(e.message || tail || `claude 退出码 ${code}`)
    }
    throw e
  }
}

async function translateBatch(sentences, lang, invoke) {
  const prompt = buildPrompt(sentences, lang)
  let lastErr
  for (let attempt = 0; attempt <= BATCH_RETRIES; attempt++) {
    try {
      const raw = await invoke(prompt)
      return validateTranslations(sentences, extractJsonArray(raw))
    } catch (e) {
      lastErr = e
      if (attempt === BATCH_RETRIES) break
    }
  }
  throw lastErr
}

/**
 * 翻译英文字句列表，返回等长译文字符串数组。
 *
 * @param {string[]} sentences
 * @param {string} lang
 * @param {{ batchSize?: number, invoke?: (prompt: string) => Promise<string>, onBatch?: Function }} [opts]
 */
export async function translateSentences(sentences, lang = 'zh', opts = {}) {
  if (!Array.isArray(sentences) || !sentences.length) return []
  const batchSize = Math.max(1, opts.batchSize || BATCH_SIZE)
  const invoke = opts.invoke || ((prompt) => invokeClaude(prompt))
  const out = []
  const total = Math.ceil(sentences.length / batchSize)
  for (let i = 0; i < sentences.length; i += batchSize) {
    const batch = sentences.slice(i, i + batchSize)
    const n = Math.floor(i / batchSize) + 1
    opts.onBatch?.({ n, total, from: i, size: batch.length })
    const translated = await translateBatch(batch, lang, invoke)
    out.push(...translated)
  }
  return validateTranslations(sentences, out)
}
