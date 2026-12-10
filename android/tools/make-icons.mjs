// 从 public/icons/icon-512.png 生成 Android 各密度的启动图标。
// 只跑一次；图标源文件改动后重跑即可。
import sharp from 'sharp'
import { mkdir, copyFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const src = resolve(root, '../public/icons/icon-512.png')

// Android 各密度启动图标的边长
const DENSITIES = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192,
}

for (const [dir, size] of Object.entries(DENSITIES)) {
  const outDir = resolve(here, '../res', dir)
  await mkdir(outDir, { recursive: true })
  await sharp(src).resize(size, size, { fit: 'cover' }).png().toFile(resolve(outDir, 'ic_launcher.png'))
  console.log(`${dir}  ${size}x${size}`)
}

// 512 的原始图也留一份给 play 商店/调试用
await mkdir(resolve(here, '../res/mipmap-xxxhdpi'), { recursive: true })
await copyFile(src, resolve(here, '../res/mipmap-xxxhdpi/ic_launcher-512.png'))
console.log('完成')
