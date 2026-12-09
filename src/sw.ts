/**
 * 自定义 Service Worker。
 *
 * 用 injectManifest 模式而不是 generateSW —— 因为音频的缓存策略
 * 标准 generateSW 表达不了，必须手写：
 *
 * 1. 外壳（HTML / JS / CSS / 图标 / manifest）走 precache，断网也能开。
 * 2. 音频（.opus，单个 5–90MB）必须处理 Range 请求：
 *    iOS Safari 播 <audio> 时一定会先发 `Range: bytes=0-1` 探元数据，
 *    不响应 206 的话音频直接不播。而首次请求本身就可能带 Range，
 *    此时网络只回一个片段，缓存里存不下整份 —— 所以策略是
 *    「遇到 Range 先确保缓存有整份，再从缓存切片」。
 * 3. JSON 元数据（每场 30KB–3.4MB）走 stale-while-revalidate：
 *    秒开，同时后台悄悄更新（素材重新生成后文件名不变，不能纯缓存优先）。
 * 4. YouTube 的请求一律不拦 —— 跨域、带配额、还可能被墙，
 *    交给浏览器原生处理，失败由界面层的错误提示兜住。
 */

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

// ---------------------------------------------------------------------------
// 类型
//
// 项目的 tsconfig 只有 lib.dom，没有 WindowOrWorkerGlobalScope 那一套 SW 类型
// （为了几个常量去引 @types/serviceworker 不划算）。这里就地声明用到的部分，
// 避免整个仓库的类型环境被 SW 的类型定义污染。
// ---------------------------------------------------------------------------

interface ManifestEntry {
  url: string
  revision: string | null
}

/** 只取我们用到的两个字段，其余交给 JS 运行时 */
type FetchEvent = Event & {
  readonly request: Request
  respondWith(r: Response | Promise<Response>): void
}

const sw = self as unknown as {
  skipWaiting(): Promise<void>
  addEventListener(
    type: 'message' | 'fetch',
    listener: (e: Event | FetchEvent) => void,
  ): void
}

// 这个项目的 tsconfig 只有 lib.dom，`self` 的类型是 Window & typeof globalThis，
// 没有 __WB_MANIFEST。就地扩充 Window，比引入整套 @types/serviceworker 轻得多
// —— 那套定义会把整个仓库的 window 作用域换成 Worker 的，反而处处报错。
declare global {
  interface Window {
    __WB_MANIFEST: ManifestEntry[]
  }
}

// 客户端（见 src/pwa.ts）在用户点「有新版本」时发这个消息，
// 让新的 SW 跳过等待队列立刻接管，然后由客户端刷新页面。
sw.addEventListener('message', (event) => {
  const data = (event as MessageEvent<{ type?: string }>).data
  if (data?.type === 'SKIP_WAITING') void sw.skipWaiting()
})

// 新 SW 装上就立刻接管已打开的页面 —— 配合上面的提示，用户永远看到自己点确认的版本
clientsClaim()
// 版本升级时删掉上一版 precache，别在 Storage 里堆几套外壳
cleanupOutdatedCaches()

// 构建时由 vite-plugin-pwa 注入 dist 里需要预缓存的资源清单（外壳，不含素材）。
// 注意：这里必须写字面量 `self.__WB_MANIFEST` —— 注入器靠文本匹配找这个标记，
// 换成 sw.__WB_MANIFEST 之类的写法它会找不到并直接构建失败。
//
// 注入的清单本身会有重复项：`globPatterns` 扫到一遍图标，`manifest.icons` 里的那几个
// 又被插件当作 additionalManifestEntries 追加一遍。vite.config.ts 里的 manifestTransforms
// 抓不到后者（它跑在追加之前），所以在这里按 url 去重 —— 重复条目会让装 SW 时对同一
// URL 发两次请求，而且是白发的。
precacheAndRoute(
  self.__WB_MANIFEST.filter(
    (entry, i, all) => all.findIndex((e) => e.url === entry.url) === i,
  ),
)

// ---------------------------------------------------------------------------
// 音频：缓存优先 + 自己切 Range
// ---------------------------------------------------------------------------

/** 音频缓存名，带版本；改策略时改版本号即可整体失效 */
const AUDIO_CACHE = 'eonr-audio-v1'

/** 解析 `bytes=a-b` / `bytes=a-` / `bytes=-n`，返回闭区间 [start, end] */
function parseRange(header: string, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m) return null
  const [, rawStart, rawEnd] = m

  if (rawStart === '') {
    // `bytes=-500` —— 只要最后 500 字节
    const tail = Number(rawEnd)
    if (!Number.isFinite(tail) || tail <= 0) return null
    return { start: Math.max(0, size - tail), end: size - 1 }
  }

  const start = Number(rawStart)
  if (!Number.isFinite(start) || start >= size) return null
  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1)
  if (!Number.isFinite(end) || start > end) return null
  return { start, end }
}

/**
 * 从整份响应里切出 206。
 *
 * 用 Blob.slice 而不是读成 ArrayBuffer：Cache 存下的 body 在 Chromium / WebKit
 * 里都直接引用磁盘上的文件，slice 是惰性的，90MB 的音频 seek 到中段也不会
 * 把整份读进内存。
 */
async function sliceFromFull(full: Response, rangeHeader: string): Promise<Response | null> {
  const blob = await full.blob()
  const size = blob.size
  if (!size) return null

  const parsed = parseRange(rangeHeader, size)
  if (!parsed) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'content-range': `bytes */${size}` },
    })
  }

  const { start, end } = parsed
  const part = blob.slice(start, end + 1)
  const headers = new Headers()
  // content-type 必须带 —— Safari 靠它决定用哪个解码器
  const type = full.headers.get('content-type')
  if (type) headers.set('content-type', type)
  headers.set('content-range', `bytes ${start}-${end}/${size}`)
  headers.set('content-length', String(part.size))
  headers.set('accept-ranges', 'bytes')

  // 状态码必须是 206。回 200 + 完整内容会被 Safari 当成「不支持 seek」直接拒播。
  return new Response(part, { status: 206, headers })
}

/** 把整份音频抓下来写进缓存，返回完整响应 */
async function fetchAndCacheFull(request: Request, cache: Cache): Promise<Response> {
  const full = await fetch(request.url, { credentials: 'same-origin' })
  if (full.ok || full.type === 'opaque') {
    // clone 一份写缓存，原响应继续往下传，避免 body 被消费两次
    await cache.put(request.url, full.clone())
  }
  return full
}

/**
 * .opus 的完整处理链路。
 *
 * 单独挂一个原生 fetch 监听而不是 registerRoute，是因为要先用 request.headers
 * 拿到 Range —— workbox 的路由回调里拿不到原始请求头，而 Range 恰恰是关键。
 */
sw.addEventListener('fetch', (event) => {
  const e = event as FetchEvent
  const { request } = e
  if (request.method !== 'GET') return

  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  if (!/\.opus$/i.test(url.pathname)) return

  e.respondWith(
    (async () => {
      const cache = await caches.open(AUDIO_CACHE)
      const range = request.headers.get('range')

      if (range) {
        const cached = await cache.match(request.url)
        // 缓存里没有整份就先下载完整的一份，再从缓存切片。
        // 不能直接把网络的 206 透传出去：那样 Cache 里只会留下一个片段，
        // 下次 seek 到别处得重新下载，离线更是完全没得播。
        const full = cached ?? (await fetchAndCacheFull(request, cache))
        const whole = cached ? full : ((await cache.match(request.url)) ?? full)
        return (await sliceFromFull(whole, range)) ?? whole
      }

      // 不带 Range：缓存优先，命中就直接给整份
      const cached = await cache.match(request.url)
      if (cached) return cached
      return fetchAndCacheFull(request, cache)
    })(),
  )
})

// ---------------------------------------------------------------------------
// JSON 元数据：stale-while-revalidate
// ---------------------------------------------------------------------------

registerRoute(
  ({ url, request }) =>
    request.destination !== 'document' &&
    /\/(?:data|demo)\/[^/]+\.json$/.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: 'eonr-meta-v1',
    plugins: [
      new ExpirationPlugin({
        // 252 场 × 平均 300KB ≈ 75MB。给足条目上限，
        // 超了按 LRU 淘汰，顺手在配额告急时让浏览器清理这个桶。
        maxEntries: 400,
        maxAgeSeconds: 60 * 60 * 24 * 90,
        purgeOnQuotaError: true,
      }),
    ],
  }),
)

// ---------------------------------------------------------------------------
// 剩下的同源静态资源（图标、字体等）—— 一年起步的强缓存
// ---------------------------------------------------------------------------

registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin && /\.(?:png|svg|webp|ico|woff2?)$/.test(url.pathname),
  new CacheFirst({
    cacheName: 'eonr-static-v1',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 120,
        maxAgeSeconds: 60 * 60 * 24 * 365,
        purgeOnQuotaError: true,
      }),
    ],
  }),
)
