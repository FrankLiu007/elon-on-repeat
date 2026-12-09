/**
 * 句子收藏的存储层。
 *
 * 和进度、偏好一样走 localStorage（见 storage.ts），但没有 React 依赖 ——
 * 这里只维护一份内存数组 + 订阅者，组件用 useSyncExternalStore 接进去。
 *
 * 存的是「快照」而不是引用：素材重新生成后句子索引可能漂移，
 * 收藏夹里至少还能看到当初收的那句话。
 */
import { useSyncExternalStore } from 'react'
import type { Favorite, Sentence, Track, TransLang } from './types'
import { LS_FAVORITES, readItem, writeItem } from './storage'

/** 收藏 id：素材 + 句序，天然去重 */
export const favoriteId = (trackId: string, index: number) => `${trackId}#${index}`

/** 空快照要用同一个引用，否则 useSyncExternalStore 每次都认为变了 */
const EMPTY: Favorite[] = []

let cache: Favorite[] | null = null
const listeners = new Set<() => void>()

function parse(raw: string | null): Favorite[] {
  if (!raw) return EMPTY
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return EMPTY
  }
  if (!Array.isArray(data)) return EMPTY
  const list = data.filter((f): f is Favorite => {
    const v = f as Partial<Favorite> | null
    return (
      !!v &&
      typeof v.id === 'string' &&
      typeof v.trackId === 'string' &&
      typeof v.index === 'number' &&
      typeof v.en === 'string'
    )
  })
  return list.length ? list : EMPTY
}

function snapshot(): Favorite[] {
  if (!cache) cache = parse(readItem(LS_FAVORITES))
  return cache
}

function commit(next: Favorite[]): void {
  cache = next.length ? next : EMPTY
  writeItem(LS_FAVORITES, JSON.stringify(cache))
  for (const cb of listeners) cb()
}

export function isFavorite(trackId: string, index: number): boolean {
  const id = favoriteId(trackId, index)
  return snapshot().some((f) => f.id === id)
}

export function subscribeFavorites(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/**
 * 收藏 / 取消收藏一句，返回操作后的状态（true = 现在已收藏）。
 * 素材名、日期、译文都从当前素材里抄一份存下来。
 */
export function toggleFavorite(track: Track, sentence: Sentence): boolean {
  const id = favoriteId(track.id, sentence.i)
  const list = snapshot()
  if (list.some((f) => f.id === id)) {
    commit(list.filter((f) => f.id !== id))
    return false
  }
  const tr: Partial<Record<TransLang, string>> = {}
  for (const [lang, text] of Object.entries(sentence.tr ?? {})) {
    if (text) tr[lang as TransLang] = text
  }
  const fav: Favorite = {
    id,
    trackId: track.id,
    trackTitle: track.title,
    date: track.date,
    index: sentence.i,
    en: sentence.en,
    ...(Object.keys(tr).length ? { tr } : {}),
    start: sentence.start,
    end: sentence.end,
    addedAt: Date.now(),
  }
  commit([...list, fav])
  return true
}

export function removeFavorite(id: string): void {
  const list = snapshot()
  if (!list.some((f) => f.id === id)) return
  commit(list.filter((f) => f.id !== id))
}

/** 组件里用这个读收藏列表 */
export function useFavorites(): Favorite[] {
  return useSyncExternalStore(subscribeFavorites, snapshot, () => EMPTY)
}
