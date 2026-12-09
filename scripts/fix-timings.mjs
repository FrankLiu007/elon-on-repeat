#!/usr/bin/env node
/**
 * 清洗已生成的字幕文件里的时间戳
 *
 * 批量跑完后用来做最后一道清理：
 *   - 保证 start 单调不减
 *   - 保证 end >= start
 *   - 保证后一句的 start >= 前一句的 end（消除重叠）
 *
 * 只改 public/data/*.json，不重新抓取。
 *
 * 用法：node scripts/fix-timings.mjs [--dry]
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT_DIR = path.join(path.resolve(import.meta.dirname, '..'), 'public', 'data')

const dry = process.argv.includes('--dry')

async function main() {
  const files = (await fs.readdir(OUT_DIR)).filter((f) => f.endsWith('.json') && f !== 'index.json')

  let totalFixed = 0
  let changedFiles = 0

  for (const f of files) {
    const p = path.join(OUT_DIR, f)
    const j = JSON.parse(await fs.readFile(p, 'utf8'))
    const s = j.sentences
    if (!Array.isArray(s)) continue

    let fixed = 0
    for (let i = 0; i < s.length; i++) {
      const cur = s[i]
      const prev = i > 0 ? s[i - 1] : null

      if (typeof cur.start !== 'number' || typeof cur.end !== 'number') continue
      if (cur.end < cur.start) {
        cur.end = cur.start
        fixed++
      }
      if (prev && cur.start < prev.start) {
        cur.start = prev.start
        fixed++
      }
      if (prev && cur.end < prev.end) {
        cur.end = Math.max(cur.start, prev.end)
        fixed++
      }
      if (prev && cur.start < prev.end) {
        cur.start = prev.end
        if (cur.end < cur.start) cur.end = cur.start
        fixed++
      }
    }

    if (fixed) {
      totalFixed += fixed
      changedFiles++
      console.log(`  ${f}: 修正 ${fixed} 处`)
      if (!dry) {
        await fs.writeFile(p, JSON.stringify(j), 'utf8')
      }
    }
  }

  console.log(
    `\n${dry ? '（dry-run，未写入）' : '已写入'}：${changedFiles} 个文件，共修正 ${totalFixed} 处时间戳`,
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
