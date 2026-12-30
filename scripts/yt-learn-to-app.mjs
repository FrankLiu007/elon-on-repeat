#!/usr/bin/env node
/**
 * 把 study/<videoId>/ 的学习资料导入播放器素材目录。
 *
 *   public/data/yt-<videoId>.json
 *   public/data/yt-<videoId>.opus     （有本地音频时）
 *   public/data/index.json
 *
 * 同步一份到 dist/data/（若该目录存在）。可选 --push 推到 Android。
 *
 * 用法：
 *   node scripts/yt-learn-to-app.mjs --id=yt-<videoId>
 *   node scripts/yt-learn-to-app.mjs --id=<videoId>
 *   node scripts/yt-learn-to-app.mjs --all
 *   node scripts/yt-learn-to-app.mjs --id=yt-<videoId> --push
 */

import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { TRANS_LANGS } from './yt-core.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const STUDY_ROOT = path.join(ROOT, 'study')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const DIST_DATA_DIR = path.join(ROOT, 'dist', 'data')
const ADB = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe')
const PHONE_DATA = '/sdcard/Android/data/com.eonrepeat.app/files/www/data'

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let out = '', err = ''
    c.stdout.on('data', (d) => { out += d })
    c.stderr.on('data', (d) => { err += d })
    c.on('error', reject)
    c.on('close', (code) => code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`)))
  })
}

export function videoIdFromArg(id) {
  const s = String(id || '').trim()
  if (!s) return null
  return s.startsWith('yt-') ? s.slice(3) : s
}

function sanitizeTrack(track) {
  const langs = ['en']
  for (const l of TRANS_LANGS) {
    if (track.languages?.includes(l) || track.sentences?.some((s) => s.tr?.[l])) langs.push(l)
  }
  return {
    ...track,
    languages: langs,
    bilingual: langs.includes('zh'),
  }
}

async function loadIndex() {
  const p = path.join(DATA_DIR, 'index.json')
  if (!existsSync(p)) return { generatedAt: new Date().toISOString(), entries: [] }
  const index = JSON.parse(await fs.readFile(p, 'utf8'))
  if (!Array.isArray(index.entries)) index.entries = []
  return index
}

async function syncDist(names) {
  if (!existsSync(path.join(ROOT, 'dist'))) return 0
  await fs.mkdir(DIST_DATA_DIR, { recursive: true })
  let synced = 0
  for (const name of names) {
    const src = path.join(DATA_DIR, name)
    const dst = path.join(DIST_DATA_DIR, name)
    if (!existsSync(src)) continue
    const [a, b] = await Promise.all([fs.readFile(src), fs.readFile(dst).catch(() => null)])
    if (b && Buffer.compare(a, b) === 0) continue
    await fs.copyFile(src, dst)
    synced++
  }
  return synced
}

async function pushPhone(names) {
  if (!existsSync(ADB)) throw new Error(`找不到 adb: ${ADB}`)
  log(`推送 ${names.length} 个文件到手机...`)
  for (const name of names) {
    await run(ADB, ['push', path.join(DIST_DATA_DIR, name), `${PHONE_DATA}/${name}`])
  }
  await run(ADB, ['shell', 'am', 'force-stop', 'com.eonrepeat.app'])
  await run(ADB, ['shell', 'am', 'start', '-n', 'com.eonrepeat.app/.MainActivity'])
  log('已推送并重启 app')
}

export async function importStudy({ id, push = false } = {}) {
  const videoId = videoIdFromArg(id)
  if (!videoId) throw new Error('需要 --id=yt-<videoId> 或 --id=<videoId>')
  const studyDir = path.join(STUDY_ROOT, videoId)
  const trackPath = path.join(studyDir, 'track.json')
  if (!existsSync(trackPath)) throw new Error(`找不到 ${trackPath}，请先跑 yt-learn.mjs`)

  await fs.mkdir(DATA_DIR, { recursive: true })
  const track = sanitizeTrack(JSON.parse(await fs.readFile(trackPath, 'utf8')))
  const playerId = track.id || `yt-${videoId}`
  track.id = playerId

  const jsonName = `${playerId}.json`
  const opusName = `${playerId}.opus`
  const srcOpus = path.join(studyDir, 'audio.opus')
  const hasAudio = existsSync(srcOpus)
  if (hasAudio) {
    track.audio = opusName
    track.audioBytes = (await fs.stat(srcOpus)).size
    await fs.copyFile(srcOpus, path.join(DATA_DIR, opusName))
  } else {
    track.audio = null
    track.audioBytes = 0
  }
  await fs.writeFile(path.join(DATA_DIR, jsonName), JSON.stringify(track), 'utf8')

  const index = await loadIndex()
  const meta = {
    id: playerId,
    title: track.title,
    date: track.date,
    audio: track.audio,
    audioBytes: track.audioBytes,
    durationSec: track.durationSec,
    sentenceCount: track.sentenceCount,
    languages: track.languages,
    bilingual: track.bilingual,
    ytId: track.ytId || videoId,
  }
  const pos = index.entries.findIndex((e) => e.id === playerId)
  if (pos >= 0) index.entries[pos] = meta
  else index.entries.unshift(meta)
  index.generatedAt = new Date().toISOString()
  await fs.writeFile(path.join(DATA_DIR, 'index.json'), JSON.stringify(index, null, 2), 'utf8')

  const names = [jsonName, 'index.json']
  if (hasAudio) names.push(opusName)
  const synced = await syncDist(names)
  log(`已导入 ${playerId} → public/data/（${track.sentenceCount} 句，译文语言 ${track.languages.filter((l) => l !== 'en').join(',') || '无'}）`)
  if (synced) log(`已同步 ${synced} 个文件到 dist/data/`)

  if (push) {
    if (!existsSync(path.join(ROOT, 'dist'))) {
      warn('dist/ 不存在，先把 public/data 拷到 dist/data 再推送')
      await fs.mkdir(DIST_DATA_DIR, { recursive: true })
      for (const name of names) {
        await fs.copyFile(path.join(DATA_DIR, name), path.join(DIST_DATA_DIR, name))
      }
    }
    await pushPhone(names)
  }

  return { playerId, names, track }
}

function parseArgs(argv) {
  const opts = { id: null, all: false, push: false }
  for (const a of argv) {
    if (a === '--all') opts.all = true
    else if (a === '--push') opts.push = true
    else if (a.startsWith('--id=')) opts.id = a.slice(5)
  }
  return opts
}

async function listStudyIds() {
  if (!existsSync(STUDY_ROOT)) return []
  const names = await fs.readdir(STUDY_ROOT)
  const ids = []
  for (const name of names) {
    if (existsSync(path.join(STUDY_ROOT, name, 'track.json'))) ids.push(name)
  }
  return ids
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.all) {
    const ids = await listStudyIds()
    if (!ids.length) throw new Error('study/ 下没有可导入的 track.json')
    for (const id of ids) await importStudy({ id, push: opts.push })
    return
  }
  if (!opts.id) {
    console.error('用法: node scripts/yt-learn-to-app.mjs --id=yt-<videoId> [--push]')
    process.exit(1)
  }
  await importStudy({ id: opts.id, push: opts.push })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
