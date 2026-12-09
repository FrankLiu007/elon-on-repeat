import { useEffect, useState } from 'react'
import {
  applyTheme,
  resolveTheme,
  watchSystemTheme,
  type ResolvedTheme,
  type ThemePref,
} from '../theme'

/**
 * 把主题偏好落到 <html data-theme> 上，返回当前实际生效的主题。
 * 偏好为「跟系统」时会跟随系统切换实时更新。
 */
export function useTheme(pref: ThemePref): ResolvedTheme {
  const [theme, setTheme] = useState<ResolvedTheme>(() => resolveTheme(pref))

  useEffect(() => {
    const initial = resolveTheme(pref)
    setTheme(initial)
    applyTheme(initial)

    if (pref !== 'system') return
    return watchSystemTheme((t) => {
      setTheme(t)
      applyTheme(t)
    })
  }, [pref])

  return theme
}
