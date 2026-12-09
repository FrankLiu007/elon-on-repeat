/**
 * localStorage 访问层。
 *
 * 所有键都走这里，前缀集中在一处 —— 换名字时只改 PREFIX。
 * LEGACY_PREFIX 是改名前的旧前缀，读的时候兜底一次，
 * 这样老用户的听读进度不会丢；写永远只写新前缀，
 * 旧键留给浏览器自然淘汰（也可以在合适时机清理）。
 */

const PREFIX = 'elon-on-repeat:'
const LEGACY_PREFIX = 'elon-loop:'

export const LS_LAST_TRACK = 'last-track'
export const LS_PREFS = 'prefs'
/** 收藏的句子（整份 JSON 数组） */
export const LS_FAVORITES = 'favorites'
/** 置顶的素材（id 数组，最近的在前） */
export const LS_PINS = 'pins'
export const lsIndexKey = (trackId: string) => `last-index:${trackId}`
/** 每场素材各自记住上次用的音源 */
export const lsSourceKey = (trackId: string) => `source:${trackId}`

export function readItem(key: string): string | null {
  try {
    const value = localStorage.getItem(PREFIX + key)
    if (value !== null) return value
    return localStorage.getItem(LEGACY_PREFIX + key)
  } catch {
    return null
  }
}

export function writeItem(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value)
  } catch {
    // 隐私模式 / 配额满，静默降级：不影响播放
  }
}
