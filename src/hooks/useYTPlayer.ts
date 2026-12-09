import { useEffect, useRef, useState } from 'react'
import type { YTPlayer } from '../yt'
import { describeYTError, loadYT, YT_STATE } from '../yt'

/**
 * YouTube 内嵌播放器的 React 封装。
 *
 * 关键点：YT.Player 会把挂载点替换成 iframe，所以挂载点必须是 React 不管的
 * 节点 —— 我们在 wrapper 里手动 append 一个 div 给 YT 用，
 * React 只负责 wrapper 本身，卸载时不会和 YT 抢 DOM。
 */
export function useYTPlayer(videoId: string | null) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YTPlayer | null>(null)

  const [ready, setReady] = useState(false)
  /** 原始异常（可能是 I18nError），界面层按当前语言翻译 */
  const [error, setError] = useState<unknown>(null)
  const [state, setState] = useState<number>(YT_STATE.UNSTARTED)

  useEffect(() => {
    setReady(false)
    setError(null)
    setState(YT_STATE.UNSTARTED)
    playerRef.current = null

    const wrap = wrapRef.current
    if (!videoId || !wrap) return

    let disposed = false
    const mount = document.createElement('div')
    mount.className = 'yt__mount'
    wrap.appendChild(mount)

    loadYT()
      .then((YT) => {
        if (disposed) return
        playerRef.current = new YT.Player(mount, {
          videoId,
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!disposed) setReady(true)
            },
            onError: (e) => {
              if (!disposed) setError(describeYTError(e.data))
            },
            onStateChange: (e) => {
              if (!disposed) setState(e.data)
            },
          },
        })

        // 开发期把实例挂到 window，方便在控制台/自动化里检查播放状态。
        // 用 getter 而不是直接赋值 —— StrictMode 下 effect 会跑两遍，
        // 直接赋值会留下被销毁的旧实例。
        if (import.meta.env.DEV) {
          ;(window as unknown as { __yt?: unknown }).__yt = new Proxy(
            {},
            {
              get: (_t, prop) =>
                (playerRef.current as unknown as Record<string | symbol, unknown>)?.[prop],
            },
          )
        }
      })
      .catch((e: unknown) => {
        if (!disposed) {
          setError(e)
        }
      })

    return () => {
      disposed = true
      try {
        playerRef.current?.destroy()
      } catch {
        // YT 偶尔在已被移除的节点上抛错，忽略
      }
      playerRef.current = null
      wrap.innerHTML = ''
    }
  }, [videoId])

  return { wrapRef, playerRef, ready, error, state }
}
