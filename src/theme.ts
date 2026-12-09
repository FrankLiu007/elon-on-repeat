/**
 * 主题（浅色 / 深色）的纯逻辑部分，不碰 React。
 *
 * 偏好有三种：跟系统 / 强制浅色 / 强制深色。
 * 「跟系统」在运行时解析成实际主题，并监听系统切换。
 * 最终主题写到 <html data-theme="light|dark"> 上，CSS 里靠它切变量。
 */

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

/** 点一下按钮的轮换顺序：跟系统 → 浅色 → 深色 → 跟系统 */
const CYCLE: ThemePref[] = ['system', 'light', 'dark']

/** 三种偏好各配一个字形，避免 emoji 在不同系统上样式不一 */
export const THEME_GLYPH: Record<ThemePref, string> = {
  system: '◐',
  light: '☀',
  dark: '☾',
}

/** 与 styles.css 里的 --bg / 浏览器地址栏配色保持一致 */
const META_COLOR: Record<ResolvedTheme, string> = {
  light: '#f6f7f9',
  dark: '#0b0d10',
}

export function isThemePref(v: unknown): v is ThemePref {
  return v === 'system' || v === 'light' || v === 'dark'
}

export function nextThemePref(pref: ThemePref): ThemePref {
  const i = CYCLE.indexOf(pref)
  return CYCLE[(i + 1) % CYCLE.length]
}

function lightQuery(): MediaQueryList | null {
  if (typeof window === 'undefined' || !window.matchMedia) return null
  return window.matchMedia('(prefers-color-scheme: light)')
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref !== 'system') return pref
  return lightQuery()?.matches ? 'light' : 'dark'
}

export function applyTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', META_COLOR[theme])
}

/**
 * 订阅系统主题变化，返回取消订阅函数。
 * 只有 pref === 'system' 时才需要挂这个监听。
 */
export function watchSystemTheme(cb: (theme: ResolvedTheme) => void): () => void {
  const mq = lightQuery()
  if (!mq) return () => {}
  const handler = () => cb(mq.matches ? 'light' : 'dark')
  // 老 Safari 只有 addListener
  if (mq.addEventListener) {
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }
  mq.addListener(handler)
  return () => mq.removeListener(handler)
}
