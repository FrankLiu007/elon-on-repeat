/**
 * 置顶素材的存储层。
 *
 * 和收藏夹（favorites.ts）、进度（storage.ts）一样走 localStorage，
 * 没有 React 依赖 —— 这里只维护一份内存数组 + 订阅者，
 * 组件用 useSyncExternalStore 接进去。
 *
 * 存的是素材 id 的有序表：**最近钉的排最前**。
 * 允许多个置顶 —— 主线素材 + 几场想接着啃的都钉上去。
 */
import { useSyncExternalStore } from 'react'
import { LS_PINS, readItem, writeItem } from './storage'

/** 空快照要用同一个引用，否则 useSyncExternalStore 每次都认为变了 */
const EMPTY: string[] = []

let cache: string[] | null = null
const listeners = new Set<() => void>()

function parse(raw: string | null): string[] {
  if (!raw) return EMPTY
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return EMPTY
  }
  if (!Array.isArray(data)) return EMPTY
  // 去重：脏数据里同一场出现两次会让它在列表里叠两遍
  const list = [...new Set(data.filter((v): v is string => typeof v === 'string' && !!v))]
  return list.length ? list : EMPTY
}

function snapshot(): string[] {
  if (!cache) cache = parse(readItem(LS_PINS))
  return cache
}

function commit(next: string[]): void {
  cache = next.length ? next : EMPTY
  writeItem(LS_PINS, JSON.stringify(cache))
  for (const cb of listeners) cb()
}

export function subscribePins(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function isPinned(trackId: string): boolean {
  return snapshot().includes(trackId)
}

/**
 * 置顶 / 取消置顶一场，返回操作后的状态（true = 现在已置顶）。
 * 新钉的插到最前，钉完立刻能在列表顶部看到。
 */
export function togglePin(trackId: string): boolean {
  const list = snapshot()
  if (list.includes(trackId)) {
    commit(list.filter((id) => id !== trackId))
    return false
  }
  commit([trackId, ...list])
  return true
}

/** 组件里用这个读置顶列表（有序，最近的在前） */
export function usePins(): string[] {
  return useSyncExternalStore(subscribePins, snapshot, () => EMPTY)
}
