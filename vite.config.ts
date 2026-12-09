import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // injectManifest：Service Worker 手写在 src/sw.ts。
      // 音频要自己切 Range 请求，generateSW 表达不了（详见 src/sw.ts 的注释）。
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // 更新由用户在界面里确认（src/pwa.ts 的提示条），不偷偷换掉正在放的音频
      registerType: 'prompt',
      // 手动注册，拿到注册句柄才能实现「有新版本」提示
      injectRegister: null,

      manifest: {
        name: 'Elon on Repeat',
        short_name: 'Elon Repeat',
        description:
          '把 Elon Musk 的演讲切成一句一句，单句循环的英语精听播放器',
        // base 是 './'，所以 manifest 里也一律用相对路径 —— 部署到
        // 仓库根目录还是子路径（GitHub Pages）都不用改配置
        start_url: './',
        scope: './',
        display: 'standalone',
        // 不锁方向：竖屏精听舒服，横屏看 YouTube 视频也顺手
        background_color: '#0b0d10',
        theme_color: '#0b0d10',
        lang: 'zh-CN',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },

      injectManifest: {
        // Service Worker 打成 IIFE 而不是 ESM：
        // Safari 15 及更早不支持 module 类型的 SW，IIFE 是兼容性最稳的形态
        rollupFormat: 'iife',
        // 只预缓存「外壳」。素材绝不能进 precache：
        // dist 里 public/data 有 2.2GB 音频 + 75MB JSON，全塞进去安装必然失败。
        // 音频走 src/sw.ts 里的运行时缓存，JSON 走 stale-while-revalidate。
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        globIgnores: [
          '**/data/**',
          '**/demo/**',
          // 手工调试用的页面，不是应用的一部分
          '**/yt-loop-test.html',
        ],
        // 超过这个体积的东西不进 precache —— 兜底，防止哪天漏了上面的 globIgnores
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // 注意：manifest.icons 里的图标是插件在 transform **之后**追加的额外条目，
        // 这里去不掉。真正的去重在 src/sw.ts 里做（按 url 去重后再 precacheAndRoute）。
        manifestTransforms: [
          (entries) => {
            const seen = new Set<string>()
            const manifest = entries.filter((e) => {
              if (seen.has(e.url)) return false
              seen.add(e.url)
              return true
            })
            return { manifest, warnings: [] }
          },
        ],
      },
    }),
  ],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5180,
  },
})
