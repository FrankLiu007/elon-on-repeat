#!/usr/bin/env node
/**
 * 生成图标 —— 从一张主绘图（assets/logo-source.png）栅格化出所有需要的尺寸。
 *
 * 分工：
 *   这个脚本只负责「缩放、留白、编码」。产出一律是**透明底 + logo 原本的剪影**，
 *   不在图里烤圆角、不垫底板。形状（圆角/圆形/异形）由网页那层用 CSS 决定
 *   —— 见 styles.css 里的 .picker__logo / mask 相关规则。
 *   这样改形状不用重跑脚本，改一行 CSS 就够。
 *
 * 为什么主图是位图而不是内联 SVG：
 *   现在的标志是一整张插画（人物 + 循环箭头 + 火箭 + 字标），不是几条路径能表达的形状。
 *   主图放在 assets/（不在 public/ 下），所以既不进 dist、也不会被 Service Worker 预缓存。
 *
 * 产物（都写进 public/icons/）：
 *   icon-192.png / icon-512.png        PWA 标准图标，透明底
 *   icon-maskable-512.png              Android 自适应图标：内容缩进中间 80% 安全区，
 *                                      系统会自己套圆形/水滴形再裁，裁不到主体
 *   apple-touch-icon.png               180×180，iOS「添加到主屏幕」用；
 *                                      iOS 不认 manifest 里的 icons，只认这个链在 <head> 的文件
 *   favicon-32.png                     浏览器标签页（只取人物那半张，小尺寸下才认得出）
 *   favicon.svg                        同一张图包一层 SVG，给优先选矢量的浏览器
 *   logo-mark.png                      网页里显示的标志（列表页头部），由 CSS 加形状
 *
 * 用法：
 *   npm run icons
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'assets', 'logo-source.png')
const OUT_DIR = path.join(ROOT, 'public', 'icons')

/**
 * 底板色 —— 只有两个地方用到，都是被操作系统逼的：
 *
 *   apple-touch-icon  iOS 不支持透明，透明区域直接渲染成**黑色**。
 *                     不垫底的话，主屏幕上就是一个黑方块里浮着一张脸。
 *   icon-maskable     Android 的自适应图标要求整块铺满，系统会裁成圆形/水滴形。
 *                     留透明边的话，裁完边缘会露出系统默认的背景色。
 *
 * 其余图标保持透明，形状交给使用方（浏览器标签页 / 网页 CSS）。
 */
const PLATE = '#f6f7f9'

/**
 * 只按透明度裁掉四周留白 —— 主图周围有一圈透明安全边，不裁掉的话图标里全是空气，
 * logo 会被缩得比应有的小。
 */
async function trimSource() {
  const { data, info } = await sharp(SRC)
    .ensureAlpha()
    .trim({ threshold: 12 })
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

/**
 * 把图缩放到画布中央，四周留透明边。
 *
 * pad 是留边占边长的比例：maskable 要给到 0.1（内容 = 中间 80%，系统的圆形/水滴形裁切
 * 才不会切到箭头和火箭），普通图标留一点点就够。
 *
 * 默认不铺底板 —— 剪影就是 logo 自己的样子，形状交给使用方。
 * plate=true 只在系统硬性要求整块不透明时才用（iOS / Android 自适应图标）。
 *
 * quantize 走调色板编码：512 的真彩 PNG 里那张插画有大量噪点，压完 200KB 上下；
 * 调色板版只要几十 KB，肉眼几乎看不出区别（偏差集中在外套的平滑渐变上）。
 * 图标躺在 public/icons/ 里、还要进 SW 预缓存，值这个取舍。
 */
async function render({ source, size, pad = 0, plate = false, quantize = false, file }) {
  const inner = Math.round(size * (1 - pad * 2))
  const art = await sharp(source.data)
    .resize(inner, inner, { fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()

  // 底板是一块实心方块，不带圆角：iOS/Android 会自己套形状，
  // 这里再画圆角只会出现双层圆角或者边缘露底
  const base = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: plate ? PLATE : { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
  const canvas = base.composite([{ input: art, gravity: 'center' }])

  const out = path.join(OUT_DIR, file)
  await (quantize
    ? canvas.png({ compressionLevel: 9, palette: true, effort: 10 })
    : canvas.png({ compressionLevel: 9 })
  ).toFile(out)

  const { size: bytes } = await fs.stat(out)
  console.log(`  ${file.padEnd(24)} ${size}×${size}  ${(bytes / 1024).toFixed(1)} KB`)
}

/**
 * 标签页图标包一层 SVG：浏览器优先选 SVG，显示器换 DPR 时不用重抓图。
 * 图还是那张位图，只是内嵌成 data URI —— 插画没有可矢量的路径，包一层是为了省一次请求。
 */
async function writeFaviconSvg(source) {
  const png = await sharp(source.data)
    .resize(96, 96, { fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9, palette: true, effort: 10 })
    .toBuffer()
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <image width="96" height="96" href="data:image/png;base64,${png.toString('base64')}"/>
</svg>
`
  const out = path.join(OUT_DIR, 'favicon.svg')
  await fs.writeFile(out, svg)
  const { size: bytes } = await fs.stat(out)
  console.log(`  ${'favicon.svg'.padEnd(24)} 96×96    ${(bytes / 1024).toFixed(1)} KB`)
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true })

  let src
  try {
    src = await trimSource()
  } catch {
    console.error(`找不到主图 ${path.relative(ROOT, SRC)}。`)
    console.error('所有图标都是从这张图栅格化出来的，把它放回去再跑一次。')
    process.exitCode = 1
    return
  }

  console.log('生成图标 →', path.relative(ROOT, OUT_DIR))
  console.log(`  主图 ${src.width}×${src.height}（已裁掉透明留白）`)

  // 标准图标：留 6% 的边，防止某些桌面环境把边角裁掉一点时贴着描边。
  // 透明底 —— 浏览器标签页和桌面会按自己的形状铺底
  await render({ source: src, size: 192, pad: 0.06, quantize: true, file: 'icon-192.png' })
  await render({ source: src, size: 512, pad: 0.06, quantize: true, file: 'icon-512.png' })

  // 自适应图标：内容缩到中间 80%。Android 会套自己的形状再裁掉最多 20% 的边，
  // 不缩进安全区的话箭头尾部和火箭会被切掉。底板铺满 —— 留透明边的话，
  // 裁成圆形后边缘会露出系统底色
  await render({
    source: src,
    size: 512,
    pad: 0.1,
    plate: true,
    quantize: true,
    file: 'icon-maskable-512.png',
  })

  // iOS 不支持透明，透明区会被渲染成黑色，所以这张必须垫底。
  // iOS 自己加圆角，这里不能画圆角
  await render({
    source: src,
    size: 180,
    pad: 0.08,
    plate: true,
    quantize: true,
    file: 'apple-touch-icon.png',
  })

  // 全部用同一张完整 logo，只是缩放到不同尺寸 —— 不裁切、不改构图。
  // 透明底：标签栏和页面可能浅也可能深，插画自己带深色描边，两边都立得住
  await render({ source: src, size: 32, pad: 0.04, file: 'favicon-32.png' })
  await writeFaviconSvg(src)

  // 网页里的标志：透明底，形状和边缘羽化由 CSS 给（.picker__brand-mark 的 mask）
  await render({ source: src, size: 160, pad: 0.04, quantize: true, file: 'logo-mark.png' })

  console.log('完成。这些文件都在 public/icons/，构建时会原样拷进 dist/。')
}

main().catch((e) => {
  console.error('生成图标失败：', e)
  process.exitCode = 1
})
