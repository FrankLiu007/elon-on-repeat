/**
 * 「有新版本」提示的 React 绑定。
 *
 * 逻辑在 pwa.ts（纯 TS，不依赖 React），这里只做两件事：
 * 订阅状态、把「现在更新 / 稍后」包成回调。
 *
 * 为什么值得占一个界面位置：
 *   这是个听读 App，用户会把它当原生应用挂着好几天不关页面。
 *   不主动提示的话，改了素材、改了界面，用户永远看到旧的那份。
 *   但也不能反复骚扰 —— 关掉之后这一次会话不再提示（重新打开页面会再查一次）。
 */

import { useCallback, useEffect, useState } from 'react'
import { applyUpdate, onUpdateAvailable, updateReady } from '../pwa'

export function useUpdateNotice(): {
  available: boolean
  apply: () => void
  dismiss: () => void
} {
  const [available, setAvailable] = useState(updateReady)

  useEffect(() => {
    const off = onUpdateAvailable(() => setAvailable(true))
    return () => {
      off()
    }
  }, [])

  const apply = useCallback(() => {
    setAvailable(false)
    applyUpdate()
  }, [])

  const dismiss = useCallback(() => setAvailable(false), [])

  return { available, apply, dismiss }
}
