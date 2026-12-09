#!/usr/bin/env node
/**
 * 音频下载器 —— 把 YouTube 上的原视频音轨抓下来，转成播放用的单声道 Opus。
 *
 * 为什么需要这个：
 *   播放器默认用 YouTube 内嵌播放（iframe），那需要联网，而且视频不能有广告。
 *   把音频下到本地之后，完全离线也能听，还能自己控制倍速档位。
 *
 * 为什么不用 build-data.mjs 那条管线：
 *   那条管线负责字幕（抓页面 + 对齐时间戳），本脚本只管音频，
 *   两者职责分开，可以各自断点续传。
 *
 * 关键点：YouTube 对匿名下载有机器人检测，默认客户端会被拒。
 *   --extractor-args "youtube:player_client=tv_embedded" 能绕过，
 *   失败时按 tv_embedded -> mediaconnect -> 默认 的顺序降级。
 *
 * 用法：
 *   node scripts/fetch-audio.mjs                  # 下所有缺的
 *   node scripts/fetch-audio.mjs --limit=5        # 只下 5 场，先试试
 *   node scripts/fetch-audio.mjs --id=xxx         # 只下某一场
 *   node scripts/fetch-audio.mjs --force          # 已有的也重下
 *   node scripts/fetch-audio.mjs --concurrency=2  # 并发条数（默认 3）
 *   node scripts/fetch-audio.mjs --redo=failed    # 只重跑之前失败的
 */

import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { ensureFfmpeg, ensureYtDlp, transcode } from './build-data.mjs'

const exec = promisify(execFile)

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'public', 'data')
const CACHE_DIR = path.join(ROOT, '.cache')
const STATE_PATH = path.join(CACHE_DIR, 'audio-state.json')
const WORK_DIR = path.join(CACHE_DIR, 'audio-work')

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

/**
 * yt-dlp 的播放器客户端，按优先级降级尝试。
 * 默认客户端会被 YouTube 的机器人检测拦掉（"Sign in to confirm you're not a bot"），
 * tv_embedded 和 mediaconnect 这两个嵌入式客户端不受该限制。
 */
const CLIENTS = ['tv_embedded', 'mediaconnect', 'default']

/** 单条重试次数 —— 网络抖动很常见，实测 3 次内必成 */
const RETRIES = 3

/** 单次下载的超时（毫秒）—— 超长视频容易卡住 */
const DOWNLOAD_TIMEOUT = 15 * 60 * 1000

/** 下载多久没动静就判定卡死（毫秒） */
const STALL_TIMEOUT = 90 * 1000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 删文件，失败不抛。
 *
 * Windows 上文件句柄可能还没释放（EBUSY），残留的中间文件
 * 无所谓 —— 下次运行时会被清掉，不该因此让整条下载失败。
 */
async function rmQuiet(p, opts) {
  try {
    await fs.rm(p, { force: true, ...opts })
  } catch {
    // 忽略
  }
}

// ---------------------------------------------------------------- 来源解析

/**
 * 这场素材的音频从哪儿来。
 * 优先 sourceUrl 里的 youtube 链接（那正是源站对齐过的那份音轨），
 * 退而用 ytId 字段 —— 它也是从源站页面解析出来的同一个视频。
 */
export function resolveSource(track) {
  const src = track.sourceUrl || ''
  const m = src.match(/youtube\.com\/watch\?(?:[^\s]*&)?v=([A-Za-z0-9_-]{11})/)
  if (m) return { kind: 'youtube', id: m[1], url: `https://www.youtube.com/watch?v=${m[1]}` }

  if (track.ytId) {
    return { kind: 'youtube', id: track.ytId, url: `https://www.youtube.com/watch?v=${track.ytId}` }
  }
  return { kind: 'none', id: null, url: null }
}

// ---------------------------------------------------------------- 状态

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_PATH, 'utf8'))
  } catch {
    return { done: {}, failed: {} }
  }
}

async function writeState(state) {
  await fs.mkdir(CACHE_DIR, { recursive: true })
  await fs.writeFile(STATE_PATH, JSON.stringify(state, null, 2), 'utf8')
}

// ---------------------------------------------------------------- 下载

/** 下载原始音轨到 workDir，返回文件路径 */
async function downloadRaw(ytDlp, url, workDir, client) {
  // 先清掉上一次的残留 —— 否则失败重试时会误用旧的半成品
  await rmQuiet(workDir, { recursive: true })
  await fs.mkdir(workDir, { recursive: true })

  const outTpl = path.join(workDir, 'raw.%(ext)s')
  const args = [
    '--no-warnings',
    '--no-playlist',
    '-f',
    'bestaudio/best',
    '--retries',
    '5',
    // 长视频容易卡在某个分片上，超时后让 yt-dlp 自己放弃这一条
    '--socket-timeout',
    '20',
    '--fragment-retries',
    '10',
    '--concurrent-fragments',
    '4',
    '-o',
    outTpl,
  ]
  if (client !== 'default') {
    args.push('--extractor-args', `youtube:player_client=${client}`)
  }
  args.push(url)

  // 带看门狗地跑 yt-dlp。
  //
  // 长视频（几个小时的）偶尔会卡在某个分片上不动，Node 的 exec timeout
  // 在 Windows 上杀不干净子进程，所以自己盯着目录大小：
  // 一段时间没有增长就判定为卡死，杀掉进程让重试逻辑接手。
  await runWithWatchdog(ytDlp, args, workDir)

  // yt-dlp 可能写成 .webm / .m4a / .opus 等，挑最新的那个
  const files = await fs.readdir(workDir)
  const hits = files
    .filter((f) => f.startsWith('raw.'))
    // 排除 .part 半成品
    .filter((f) => !f.endsWith('.part'))
  if (!hits.length) throw new Error('下载完成但没找到文件')
  hits.sort()
  const out = path.join(workDir, hits[hits.length - 1])
  const st = await fs.stat(out)
  if (st.size === 0) throw new Error('下载到的是空文件')
  return out
}

/**
 * 跑 yt-dlp，同时盯着下载目录大小。
 *
 * 一段时间（比如 90 秒）文件大小没变，就认为卡死了，
 * 杀掉进程并抛错，让调用方的重试逻辑换客户端再来。
 */
async function runWithWatchdog(ytDlp, args, workDir) {
  let child
  try {
    child = spawn(ytDlp, args, { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (e) {
    throw e
  }

  let stderr = ''
  child.stderr?.on('data', (d) => {
    stderr += d.toString()
  })

  let lastSize = -1
  let lastChange = Date.now()

  const watchdog = setInterval(async () => {
    try {
      const files = await fs.readdir(workDir)
      let size = 0
      for (const f of files) {
        const st = await fs.stat(path.join(workDir, f)).catch(() => null)
        if (st) size += st.size
      }
      if (size !== lastSize) {
        lastSize = size
        lastChange = Date.now()
        return
      }
      // 一直有流量的话不算卡
      if (Date.now() - lastChange < STALL_TIMEOUT) return
      // 卡住了，杀掉
      warn(`  下载卡住 ${Math.round(STALL_TIMEOUT / 1000)}s，中断重试`)
      try {
        child.kill('SIGKILL')
      } catch {
        // 已经退出了
      }
    } catch {
      // 目录读不到就忽略
    }
  }, 15_000)

  try {
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (c) => resolve(c))
    })
    if (code !== 0) {
      const last = stderr.trim().split('\n').pop() || `yt-dlp 退出码 ${code}`
      throw new Error(last)
    }
  } finally {
    clearInterval(watchdog)
  }
}

/**
 * 下载 + 转码 + 清理。
 * 客户端依次降级，网络错误则重试。
 */
async function fetchOne(ytDlp, ffmpeg, entry, opts) {
  const track = JSON.parse(
    await fs.readFile(path.join(OUT_DIR, `${entry.id}.json`), 'utf8'),
  )
  const source = resolveSource(track)

  if (source.kind === 'none') {
    return { status: 'no-source' }
  }

  const opusPath = path.join(OUT_DIR, `${entry.id}.opus`)

  // 已存在且不是 --force，直接复用
  if (!opts.force) {
    const exists = await fs.access(opusPath).then(() => true).catch(() => false)
    if (exists) {
      // 清掉上次可能残留的临时文件
      await rmQuiet(path.join(OUT_DIR, `${entry.id}.part.opus`))
      const st = await fs.stat(opusPath)
      return { status: 'exists', bytes: st.size }
    }
  }

  const workDir = path.join(WORK_DIR, entry.id)
  // 下载前先清掉这一场的旧中间文件，避免复用半成品
  await rmQuiet(workDir, { recursive: true })
  await fs.mkdir(workDir, { recursive: true })

  let lastErr
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    for (const client of CLIENTS) {
      try {
        const rawPath = await downloadRaw(ytDlp, source.url, workDir, client)

        // 先转码到临时文件，成功后再改名 —— 避免用户在这期间打开 App
        // 读到写了一半的 opus。
        // 临时名必须仍以 .opus 结尾 —— ffmpeg 靠扩展名判断输出格式。
        // 带上前缀避免和别的进程/别的重试撞车。
        const tmpPath = path.join(OUT_DIR, `${entry.id}.${client}.part.opus`)
        await rmQuiet(tmpPath)
        const bytes = await transcode(ffmpeg, rawPath, tmpPath)

        // 覆盖旧的成品。删不掉也没关系 —— rename 本身就能覆盖。
        await rmQuiet(opusPath)
        await fs.rename(tmpPath, opusPath).catch(async () => {
          // 万一旧文件被占用删不掉，rename 会失败 —— 退一步用 copy
          await fs.copyFile(tmpPath, opusPath)
          await rmQuiet(tmpPath)
        })

        // 原始文件保留在 work 目录里，不删。
        // 删文件在 Windows 上容易撞 EBUSY（句柄还没释放），
        // 而原始文件也不占多少空间，留着还能方便复查。

        return { status: 'done', bytes, client, attempt }
      } catch (e) {
        lastErr = e
        const msg = e instanceof Error ? e.message : String(e)
        // 半成品的清理由 downloadRaw 自己做，这里不用再动
        if (client === CLIENTS[CLIENTS.length - 1]) {
          warn(`  ${entry.id} · ${client} · 第 ${attempt} 次：${msg.split('\n')[0]}`)
        }
      }
    }
    if (attempt < RETRIES) await sleep(3000 * attempt)
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
}

// ---------------------------------------------------------------- 元信息回写

/**
 * 下载成功后回写 <id>.json 的 audio / audioBytes，
 * 并同步 index.json —— 前端靠这两个字段知道本地音频存在。
 */
async function updateMeta(id, bytes) {
  const trackPath = path.join(OUT_DIR, `${id}.json`)
  const track = JSON.parse(await fs.readFile(trackPath, 'utf8'))
  track.audio = `${id}.opus`
  track.audioBytes = bytes
  await fs.writeFile(trackPath, JSON.stringify(track), 'utf8')

  const indexPath = path.join(OUT_DIR, 'index.json')
  const index = JSON.parse(await fs.readFile(indexPath, 'utf8'))
  const e = index.entries.find((x) => x.id === id)
  if (e) {
    e.audio = `${id}.opus`
    e.audioBytes = bytes
  }
  await fs.writeFile(indexPath, JSON.stringify(index, null, 2), 'utf8')
}

/**
 * 校验：转码后的音频时长要跟素材的 durationSec 对得上。
 *
 * 有时会对不上 —— YouTube 上的版本比源站用的版本短（剪掉了片头或广告），
 * 这种情况下时间戳是按长版本算的，直接用会越界。
 *
 * 返回校正系数：把素材时间戳乘上这个系数就落到音频里了。
 */
async function verifyDuration(id) {
  const track = JSON.parse(await fs.readFile(path.join(OUT_DIR, `${id}.json`), 'utf8'))
  const opusPath = path.join(OUT_DIR, `${id}.opus`)
  try {
    const { stdout } = await exec('ffprobe', [
      '-hide_banner',
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      opusPath,
    ])
    const actual = Number(stdout.trim())
    const expected = track.durationSec
    if (!expected || !Number.isFinite(actual)) return null
    const diff = Math.abs(actual - expected) / expected
    return { actual, expected, diff, factor: actual / expected }
  } catch {
    return null
  }
}

/**
 * 音轨比源站短时，记下校正系数。
 *
 * 只在差得明显时才记 —— 0.1% 以内的差异是编码误差，缩放反而添乱。
 *
 * 注意这里不改时间戳本身：系数由前端统一施加（两种音源的音轨都短）。
 */
async function recordTimeScale(id, factor) {
  const trackPath = path.join(OUT_DIR, `${id}.json`)
  const track = JSON.parse(await fs.readFile(trackPath, 'utf8'))
  track.timeScale = Number(factor.toFixed(6))
  await fs.writeFile(trackPath, JSON.stringify(track), 'utf8')
}

// ---------------------------------------------------------------- cli

function parseArgs(argv) {
  const opts = {
    limit: Infinity,
    force: false,
    concurrency: 3,
    delay: 0,
    redo: 'none', // none | failed | all
    only: null,
  }
  for (const a of argv) {
    if (a === '--force') opts.force = true
    else if (a.startsWith('--limit=')) opts.limit = Number(a.slice('--limit='.length)) || Infinity
    else if (a.startsWith('--concurrency=')) {
      opts.concurrency = Math.max(1, Number(a.slice('--concurrency='.length)) || 3)
    } else if (a.startsWith('--delay=')) opts.delay = Number(a.slice('--delay='.length)) || 0
    else if (a.startsWith('--redo=')) opts.redo = a.slice('--redo='.length)
    else if (a.startsWith('--id=')) opts.only = a.slice('--id='.length).trim()
  }
  return opts
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  const index = JSON.parse(await fs.readFile(path.join(OUT_DIR, 'index.json'), 'utf8'))
  let entries = index.entries ?? []

  if (opts.only) {
    entries = entries.filter((e) => e.id === opts.only)
    if (!entries.length) {
      warn(`没找到 id=${opts.only}`)
      return
    }
  }

  const state = await readState()

  // 过滤掉不需要处理的
  entries = entries.filter((e) => {
    if (opts.force) return true
    if (opts.redo === 'failed') return !!state.failed[e.id]
    if (opts.redo === 'all') return true
    // 默认：已下过的、下过的失败项，都跳过
    if (state.done[e.id] || state.failed[e.id]) return false
    const opusPath = path.join(OUT_DIR, `${e.id}.opus`)
    return !existsSync(opusPath)
  })

  if (opts.limit !== Infinity) entries = entries.slice(0, opts.limit)

  if (!entries.length) {
    log('没有需要下载的素材')
    return
  }

  const ytDlp = await ensureYtDlp()
  const ffmpeg = await ensureFfmpeg()

  await fs.mkdir(WORK_DIR, { recursive: true })

  log(`准备下载 ${entries.length} 场（并发 ${opts.concurrency}）`)

  let done = 0
  let failed = 0
  let skipped = 0
  let cursor = 0

  const worker = async () => {
    for (;;) {
      const i = cursor++
      const entry = entries[i]
      if (!entry) return
      const n = i + 1

      try {
        const res = await fetchOne(ytDlp, ffmpeg, entry, opts)

        if (res.status === 'done') {
          const v = await verifyDuration(entry.id)
          const mb = (res.bytes / 1048576).toFixed(2)

          // 音轨比源站短（YouTube 版本剪过）时，把时间戳按比例缩放，
          // 否则末尾几句会超出音频范围，播不出来。
          let extra = ''
          if (v) {
            if (v.diff < 0.01) {
              extra = ` ✓ 时长 ${Math.round(v.actual)}s（与素材差 ${(v.diff * 100).toFixed(2)}%）`
            } else if (v.actual < v.expected) {
              await recordTimeScale(entry.id, v.factor)
              extra = ` ⚠ 音轨比源站短 ${(v.diff * 100).toFixed(1)}%，时间轴已校正`
            } else {
              extra = ` ⚠ 时长 ${Math.round(v.actual)}s 与素材 ${v.expected}s 差 ${(v.diff * 100).toFixed(1)}%（音轨更长，不影响）`
            }
          }

          await updateMeta(entry.id, res.bytes)
          state.done[entry.id] = { bytes: res.bytes, at: new Date().toISOString() }
          delete state.failed[entry.id]
          await writeState(state)

          done++
          log(`✓ [${n}/${entries.length}] ${entry.id} · ${mb}MB${extra}`)
        } else if (res.status === 'exists') {
          skipped++
          log(`· [${n}/${entries.length}] ${entry.id} · 已存在，跳过`)
        } else {
          skipped++
          log(`· [${n}/${entries.length}] ${entry.id} · 无可下载来源`)
        }
      } catch (e) {
        failed++
        const msg = e instanceof Error ? e.message : String(e)
        state.failed[entry.id] = { error: msg.split('\n')[0], at: new Date().toISOString() }
        await writeState(state)
        warn(`✗ [${n}/${entries.length}] ${entry.id}：${msg.split('\n')[0]}`)
      }

      if (opts.delay > 0) await sleep(opts.delay)
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, opts.concurrency) }, () => worker()),
  )

  log(`\n完成：成功 ${done}，失败 ${failed}，跳过 ${skipped}`)
  if (failed) {
    log('失败的条目（重跑用 --redo=failed）：')
    for (const id of Object.keys(state.failed)) log(`  · ${id}`)
  }
}

/** 同步版的文件存在检查 */
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
