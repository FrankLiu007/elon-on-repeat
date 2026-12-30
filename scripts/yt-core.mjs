#!/usr/bin/env node
/**
 * YouTube 下载 / 字幕解析的公共核心。
 *
 * 从 leah-download.mjs 抽出来，给「单条视频学习管线」和 Leah 频道下载共用。
 * 行为与原先 leah-download 内联实现保持一致：
 *   - yt-dlp 下最佳音轨，403 / 机器人检测时换 player_client 重试
 *   - ffmpeg 转单声道 48kHz Opus 32kbps
 *   - 字幕优先手工、再自动；rolling VTT 走 parseAutoVtt
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { groupSentences } from './leah-sentences.mjs'

export const YT_DLP = 'yt-dlp'
export const FFMPEG = 'ffmpeg'

/** 播放器 TransLang 支持的译文语言 */
export const TRANS_LANGS = ['zh', 'fr', 'de', 'ru', 'es']

export function rmQuiet(p, opts) {
  return fs.rm(p, { force: true, ...opts }).catch(() => {})
}

/** 跑外部命令，收集 stdout / stderr，带超时 */
export async function run(cmd, args, { timeout = 20 * 60 * 1000, allowFail = false, stdin = null } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: [stdin != null ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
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
    if (stdin != null) {
      child.stdin.on('error', () => {})
      child.stdin.end(stdin)
    }
  })
}

/**
 * 从用户输入里抽出 YouTube 视频 id。
 * 支持 watch?v=、youtu.be/、/shorts/、/embed/、/live/、裸 11 位 id。
 */
export function parseVideoId(input) {
  const s = String(input ?? '').trim()
  if (!s) return null
  if (/^[\w-]{11}$/.test(s)) return s

  const fromUrl = (raw) => {
    try {
      const u = new URL(raw)
      const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '')
      if (host === 'youtu.be') {
        const id = u.pathname.split('/').filter(Boolean)[0]
        if (id && /^[\w-]{11}$/.test(id)) return id
      }
      if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host.endsWith('.youtube.com')) {
        const v = u.searchParams.get('v')
        if (v && /^[\w-]{11}$/.test(v)) return v
        const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{11})/)
        if (m) return m[1]
      }
    } catch { /* not a URL */ }
    return null
  }

  const direct = fromUrl(s)
  if (direct) return direct
  const embedded = s.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/)
  return embedded ? embedded[1] : null
}

export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`
}

/** 单次视频元数据（时长、上传日期、实际标题）；机器人检测时换 player_client 重试 */
export async function getVideoInfo(url) {
  const clients = ['default', 'tv_embedded', 'mediaconnect', 'android_vr']
  let lastErr
  for (const client of clients) {
    const args = ['--no-warnings', '--dump-single-json', '--skip-download']
    if (client !== 'default') args.push('--extractor-args', `youtube:player_client=${client}`)
    args.push(url)
    try {
      const { stdout } = await run(YT_DLP, args)
      return JSON.parse(stdout)
    } catch (e) {
      lastErr = e
      if (!/403|Forbidden|Sign in to confirm|not a bot|not available/i.test(e.message)) throw e
    }
  }
  throw lastErr
}

/** 下载原始最佳音轨（单文件即可，不需要视频）；403 时换 player_client 重试 */
export async function downloadAudio(url, workDir) {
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
export async function transcode(rawPath, outPath) {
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

export function parseVttTime(s) {
  const m = s.trim().match(/(\d+):(\d+):(\d+)\.(\d+)/)
  if (!m) return null
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000
}

export function fmtSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const r = ms % 1000
  return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':') + `.${String(r).padStart(3, '0')}`
}

export function toSrt(cues) {
  return cues.map((c, i) =>
    `${i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n`,
  ).join('\n')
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

export function parseSrt(text) {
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

function sourceLangs(sourceLang) {
  const lang = String(sourceLang || 'en').trim() || 'en'
  if (lang === 'en' || lang === 'en-orig') return ['en-orig', 'en']
  return [`${lang}-orig`, lang]
}

/**
 * 下载字幕：默认英文字幕，优先 en-orig（原声），再 en。
 * 先试手工字幕，再试自动字幕；转成按句整理的 cues + srt。
 *
 * @param {string} url
 * @param {string} workDir
 * @param {string} id
 * @param {{ sourceLang?: string }} [opts]
 */
export async function fetchSubtitles(url, workDir, id, opts = {}) {
  const langs = sourceLangs(opts.sourceLang)
  await fs.mkdir(workDir, { recursive: true })
  // 每次下载前清掉旧的 vtt/srt，避免把上一次的残留当成这次的结果
  const old = (await fs.readdir(workDir))
    .filter((f) => f.startsWith(`${id}.`) && /\.(vtt|srt)$/.test(f))
  for (const f of old) await rmQuiet(path.join(workDir, f))

  let lastErr
  for (const subLang of langs) {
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
        let stderr = ''
        const clients = [null, 'tv_embedded', 'mediaconnect', 'android_vr']
        let files = []
        for (const client of clients) {
          const tryArgs = client
            ? [...args.slice(0, -1), '--extractor-args', `youtube:player_client=${client}`, url]
            : args
          const res = await run(YT_DLP, tryArgs, { allowFail: true, timeout: 5 * 60 * 1000 })
          stderr = res.stderr
          if (/HTTP Error 429/.test(stderr)) throw new Error('429')
          files = (await fs.readdir(workDir))
            .filter((f) => f.startsWith(`${id}.`) && /\.(vtt|srt)$/.test(f))
          if (files.length) break
          if (!/403|Forbidden|Sign in to confirm|not a bot|not available/i.test(stderr)) break
        }
        if (!files.length) continue
        const file = files[0]
        const rawPath = path.join(workDir, file)
        const raw = await fs.readFile(rawPath, 'utf8')
        const rolling = file.endsWith('.srt') ? parseSrt(raw) : parseAutoVtt(raw)
        const cues = groupSentences(rolling)
        if (!cues.length) continue
        return {
          cues,
          rolling,
          srt: toSrt(cues),
          lang: subLang,
          auto,
          raw,
          rawPath,
          rawFile: file,
          rawExt: path.extname(file).slice(1),
        }
      }
    } catch (e) {
      lastErr = e
      if (e.message === '429') continue
    }
  }
  throw lastErr || new Error('没拿到英文字幕')
}
