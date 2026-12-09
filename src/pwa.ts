/**
 * PWA 注册与更新提示。
 *
 * 为什么不用 vite-plugin-pwa 的虚拟模块 `virtual:pwa-register`：
 *   它自带一套按钮文案和 DOM 注入，跟这个项目的 i18n（中英双语）和配色对不上，
 *   而且我们需要把「有新版本」这条提示放进已有的头部区域，而不是浮一个默认小条。
 *   这里只保留真正需要的逻辑：注册、监听更新、提供「现在更新」的入口。
 *
 * 更新策略是 prompt（见 vite.config.ts）：
 *   新版本下载完先等一等，不立刻接管 —— 否则用户正在单句循环，
 *   页面在后台被换掉，播放位置和收藏就跳了。用户点确认才刷新。
 */

/** 「发现新版本」的回调，由界面层挂上去显示提示 */
type Listener = () => void

let waiting: ServiceWorker | null = null
const listeners = new Set<Listener>()

function notify() {
  for (const fn of listeners) fn()
}

/** 订阅「有新版本可用」。返回取消订阅函数。 */
export function onUpdateAvailable(fn: Listener): () => void {
  listeners.add(fn)
  // 已经处于等待状态时（比如订阅晚于事件），补一次通知
  if (waiting) fn()
  return () => listeners.delete(fn)
}

/** 当前是否有等待中的新版本 */
export function updateReady(): boolean {
  return waiting !== null
}

/**
 * 让等待中的新版本立刻接管并刷新页面。
 *
 * 先给 SW 发 SKIP_WAITING（见 src/sw.ts 的 message 监听），
 * 等它真的接管（controllerchange）之后再 reload ——
 * 直接 reload 有可能刷回来还是旧版本，白刷一次。
 */
export function applyUpdate(): void {
  const sw = waiting
  if (!sw) return

  // 只触发一次刷新：controllerchange 可能因多次 claim 重复触发
  let reloaded = false
  const reload = () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  }

  navigator.serviceWorker?.addEventListener('controllerchange', reload, { once: true })
  sw.postMessage({ type: 'SKIP_WAITING' })
  // 兜底：万一 controllerchange 没来（老浏览器 / 竞态），1 秒后也刷
  window.setTimeout(reload, 1000)
}

/**
 * 注册 Service Worker。
 *
 * 只在生产构建里注册：dev 下 Vite 的模块是按需编译的，
 * SW 缓存会把改了一半的模块钉住，改动看不见，非常难受。
 *
 * 返回的 Promise 永远 resolve —— PWA 是增强能力，注册失败不该影响播放。
 */
export async function registerSW(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  if (!import.meta.env.PROD) return

  try {
    const reg = await navigator.serviceWorker.register(
      // base 是 './'，SW 也要跟着走相对路径，否则部署到子路径会 404
      new URL('sw.js', new URL(import.meta.env.BASE_URL, window.location.href)),
      { scope: import.meta.env.BASE_URL },
    )

    // 已经装好但还在等的新版本（用户上次没点更新就关页面了）
    if (reg.waiting && navigator.serviceWorker.controller) {
      waiting = reg.waiting
      notify()
    }

    reg.addEventListener('updatefound', () => {
      const installing = reg.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        // 注意：首次安装时也会走到 installed，但那时页面还没有 controller，
        // 不该提示「有新版本」—— 用户第一次打开就看到更新提示很奇怪。
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          waiting = installing
          notify()
        }
      })
    })

    // 每次回到前台顺手查一次更新。素材和界面都可能在新版本里改过，
    // 长期开着不关的 PWA（这正是一个听读 App 的典型用法）不会自动发现新版本。
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reg.update().catch(() => {})
    })
  } catch {
    // 注册失败不影响使用：没有 SW 就是普通网页，功能一样，只是不能离线
  }
}
