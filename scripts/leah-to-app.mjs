#!/usr/bin/env node
/**
 * 把 leah-english/ 的音频 + 英文字幕转成 @android app 的素材格式，
 * 同步进 public/data/ 和 dist/data/（app 实际读后者），并推送到手机。
 *
 * app 的格式（src/types.ts）：
 *   data/index.json      { generatedAt, entries: TrackMeta[] }
 *   data/<id>.json       { id, title, date, sourceUrl, audio, audioBytes,
 *                          durationSec, languages, bilingual, sentenceCount,
 *                          orphans, sentences: [{ i, start, end, en, tr, speaker }] }
 *   data/<id>.opus       音频
 *
 * Leah 的素材来自 leah-english/<id>.en.json（按完整句整理的 start/end/text），
 * 直接映射成 sentences 即可。
 *
 * 用法：
 *   node scripts/leah-to-app.mjs            # 转换 + 同步 dist/data + 推手机
 *   node scripts/leah-to-app.mjs --no-push  # 只转换 + 同步 dist/data，不推手机
 */

import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const LEAH_DIR = path.join(ROOT, 'leah-english')
const DATA_DIR = path.join(ROOT, 'public', 'data')
const DIST_DATA_DIR = path.join(ROOT, 'dist', 'data')
const ADB = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe')
const PHONE_DATA = '/sdcard/Android/data/com.eonrepeat.app/files/www/data'

const log = (...a) => console.log(...a)
const warn = (...a) => console.warn('  !', ...a)

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    c.stdout.on('data', (d) => { out += d })
    c.stderr.on('data', (d) => { err += d })
    c.on('error', reject)
    c.on('close', (code) => code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`)))
  })
}

async function main() {
  const push = !process.argv.includes('--no-push')
  const manifest = JSON.parse(await fs.readFile(path.join(LEAH_DIR, 'index.json'), 'utf8'))
  const index = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8'))
  const existing = new Set((index.entries ?? []).map((e) => e.id))

  const toPush = []
  let added = 0
  let updated = 0

  for (const item of manifest) {
    const id = item.id
    const opus = `${id}.opus`
    const srt = `${id}.en.srt`
    const json = `${id}.en.json`
    const srcOpus = path.join(LEAH_DIR, opus)
    const srcSrt = path.join(LEAH_DIR, srt)
    const srcJson = path.join(LEAH_DIR, json)
    if (!existsSync(srcOpus) || !existsSync(srcSrt) || !existsSync(srcJson)) {
      warn(`${id}: 缺文件，跳过`)
      continue
    }

    const sub = JSON.parse(await fs.readFile(srcJson, 'utf8'))
    const audioBytes = (await fs.stat(srcOpus)).size
    const date = sub.uploadDate
      ? `${sub.uploadDate.slice(0, 4)}-${sub.uploadDate.slice(4, 6)}-${sub.uploadDate.slice(6, 8)}`
      : ''
    const sentences = sub.cues.map((c, i) => ({
      i,
      start: Number(c.start.toFixed(3)),
      end: Number(c.end.toFixed(3)),
      en: c.text,
      speaker: null,
    }))
    const title = `Leah · ${sub.title || item.title}`

    const track = {
      id,
      title,
      date,
      sourceUrl: item.url,
      audio: opus,
      audioBytes,
      durationSec: sub.duration ?? null,
      languages: ['en'],
      bilingual: false,
      sentenceCount: sentences.length,
      orphans: 0,
      sentences,
    }
    const meta = {
      id,
      title,
      date,
      audio: opus,
      audioBytes,
      durationSec: track.durationSec,
      sentenceCount: sentences.length,
      languages: ['en'],
      bilingual: false,
      ytId: id,
    }

    await fs.writeFile(path.join(DATA_DIR, `${id}.json`), JSON.stringify(track), 'utf8')
    await fs.copyFile(srcOpus, path.join(DATA_DIR, opus))
    await fs.copyFile(srcSrt, path.join(DATA_DIR, srt))

    const pos = index.entries.findIndex((e) => e.id === id)
    if (pos >= 0) {
      index.entries[pos] = meta
      updated++
    } else {
      index.entries.unshift(meta)
      added++
    }

    toPush.push(`${id}.json`, opus, srt)
  }

  index.generatedAt = new Date().toISOString()
  const indexStr = JSON.stringify(index, null, 2)
  await fs.writeFile(path.join(DATA_DIR, 'index.json'), indexStr, 'utf8')
  toPush.push('index.json')
  log(`转换完成：新增 ${added} 条，更新 ${updated} 条，索引共 ${index.entries.length} 条`)

  // app 实际读 dist/data/（由 vite build 从 public/data/ 拷贝），这里同步一份，
  // 避免改了 public/data/ 却忘了重建 dist/ 导致手机仍是旧素材
  await fs.mkdir(DIST_DATA_DIR, { recursive: true })
  let synced = 0
  for (const name of new Set(toPush)) {
    const src = path.join(DATA_DIR, name)
    const dst = path.join(DIST_DATA_DIR, name)
    const [a, b] = await Promise.all([fs.readFile(src), fs.readFile(dst).catch(() => null)])
    if (b && Buffer.compare(a, b) === 0) continue
    await fs.copyFile(src, dst)
    synced++
  }
  log(`已同步 ${synced} 个文件到 dist/data/`)

  if (!push) return
  if (!existsSync(ADB)) throw new Error(`找不到 adb: ${ADB}`)
  log(`推送 ${toPush.length} 个文件到手机...`)
  for (const name of new Set(toPush)) {
    await run(ADB, ['push', path.join(DIST_DATA_DIR, name), `${PHONE_DATA}/${name}`])
  }
  // 重启 app 让 WebView 重新读 index.json
  await run(ADB, ['shell', 'am', 'force-stop', 'com.eonrepeat.app'])
  await run(ADB, ['shell', 'am', 'start', '-n', 'com.eonrepeat.app/.MainActivity'])
  log('已推送并重启 app')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
