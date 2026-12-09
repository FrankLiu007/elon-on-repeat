#!/usr/bin/env node
/**
 * 生成 PWA 图标 —— 从一份内联 SVG 渲染出所有需要的尺寸/变体。
 *
 * 为什么手写 SVG 而不是放一堆 PNG：
 *   图标的形状集中在 SVG 一处，改配色或形状只改这一份，跑一次脚本全平台产物就齐了。
 *   sharp 负责栅格化（它是 Vite 生态里最常见的图像依赖，带 prebuilt binary，装起来不折腾）。
 *
 * 产物（都写进 public/icons/，随 public/ 一起进 dist/）：
 *   icon-192.png / icon-512.png        Android / 桌面 PWA 的标准图标
 *   icon-maskable-512.png              Android 自适应图标：内容缩到中间 80% 安全区，
 *                                      否则被系统裁成圆形/水滴形时会切掉箭头
 *   apple-touch-icon.png               180×180，iOS「添加到主屏幕」用；
 *                                      iOS 不认 manifest 里的 icons，只认这个链在 <head> 的文件
 *   favicon-32.png / favicon.svg       浏览器标签页
 *
 * 用法：
 *   npm run icons
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'public', 'icons')

/** 跟 src/styles.css 的 --bg / --accent 同色，图标和界面是一套配色 */
const BG = '#0b0d10'
const ACCENT = '#4ea1ff'

/**
 * 图标本体。
 *
 * 图形是「循环箭头」（Lucide 的 repeat 图标那套路径），正好对上项目的核心
 * 交互 —— 单句无限循环。用纯描边而不是实心色块，小尺寸下边缘更干净。
 *
 * pad 是给内容留的白边比例：设计稿按 512 画，maskable 变体要额外多留，
 * 所以整组路径用 translate/scale 包了一层，而不是复制两份图形。
 */
function svg({ size, pad = 0.16, rounded = true }) {
  // 画布 512，内容区 = 512 * (1 - 2*pad)
  const inner = 512 * (1 - pad * 2)
  const scale = inner / 24 // 图形路径是按 24×24 的 viewBox 设计的
  const offset = 512 * pad
  // 描边宽度也按比例放大，并保证最小可辨识宽度
  const stroke = Math.max(1.75, 2.4)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${BG}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})"
     fill="none" stroke="${ACCENT}" stroke-width="${stroke}"
     stroke-linecap="round" stroke-linejoin="round">
    <path d="M17 2l4 4-4 4"/>
    <path d="M3 11v-1a4 4 0 0 1 4-4h14"/>
    <path d="M7 22l-4-4 4-4"/>
    <path d="M21 13v1a4 4 0 0 1-4 4H3"/>
  </g>
</svg>`
}

/** 单独一份 .svg 给浏览器标签页用 —— 矢量，任何 DPR 下都清晰 */
const faviconSvg = svg({ size: 512, pad: 0.14 })

/** 从 SVG 字符串栅格化成 PNG */
async function png(source, size, file) {
  const out = path.join(OUT_DIR, file)
  await sharp(Buffer.from(source))
    // 显式给一次尺寸，sharp 才会按目标分辨率重新栅格化（而不是缩放位图）
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(out)
  const { size: bytes } = await fs.stat(out)
  console.log(`  ${file.padEnd(24)} ${size}×${size}  ${(bytes / 1024).toFixed(1)} KB`)
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true })
  console.log('生成 PWA 图标 →', path.relative(ROOT, OUT_DIR))

  // 标准图标：圆角由图形自己画，系统不再裁，所以圆角可以给得比较明显
  await png(svg({ size: 192, pad: 0.16 }), 192, 'icon-192.png')
  await png(svg({ size: 512, pad: 0.16 }), 512, 'icon-512.png')

  // 自适应图标：Android 会套一层自己的形状再裁掉最多 20% 的边，内容必须缩进安全区。
  // 背景铺满整个画布（不留圆角），这样裁成任何形状都不会露白边。
  await png(svg({ size: 512, pad: 0.26, rounded: false }), 512, 'icon-maskable-512.png')

  // iOS 会自己加圆角，所以这里不能带圆角，否则会出现双层圆角
  await png(svg({ size: 180, pad: 0.18, rounded: false }), 180, 'apple-touch-icon.png')

  await png(svg({ size: 32, pad: 0.1 }), 32, 'favicon-32.png')

  await fs.writeFile(path.join(OUT_DIR, 'favicon.svg'), faviconSvg)
  console.log(`  ${'favicon.svg'.padEnd(24)}    矢量`)

  console.log('完成。这些文件都在 public/icons/，构建时会原样拷进 dist/。')
}

main().catch((e) => {
  console.error('生成图标失败：', e)
  process.exitCode = 1
})
