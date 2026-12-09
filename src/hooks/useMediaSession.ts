/**
 * 锁屏 / 通知栏 / 耳机线控的媒体控制。
 *
 * 为什么单独一个 hook：
 *   `<audio>` 只负责出声，锁屏上的「下一首」「暂停」和锁屏卡片上的标题
 *   全靠 Media Session API 自己填。iOS 16+ 和 Android Chrome 都支持，
 *   不支持的环境里整个 API 不存在，这里静默跳过。
 *
 * 语义映射 —— 精听播放器的「下一句」正好对应系统按钮的「下一曲」，
 * 「重听本句」对应 seekbackward，用户在锁屏上按一下就能重听，
 * 不用掏手机解锁，这是精听场景里最有用的一处。
 *
 * 局限（写在这里免得以后误以为有 bug）：
 *   - YouTube 内嵌音源在 iOS 上一进后台就停 —— iframe 里的播放器
 *     不受页面 Media Session 控制，也不具备后台音频权限。
 *     真要在后台听，只能用本地音频。
 *   - 桌面浏览器基本不显示这个媒体卡片，只在系统媒体面板里出现。
 */

import { useEffect } from 'react'
import type { Sentence, Track } from '../types'

interface Options {
  track: Track | null
  /** 当前句 —— 标题带上句子比只显示素材名更有用 */
  sentence: Sentence | null
  index: number
  total: number
  playing: boolean
  /** 这句有没有在播（决定能不能按播放） */
  ready: boolean
  onToggle: () => void
  onPrev: () => void
  onNext: () => void
  onReplay: () => void
}

/** 系统不认 `MediaMetadata` 时（老 Safari / 部分 WebView）整体跳过 */
function supported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator
}

export function useMediaSession({
  track,
  sentence,
  index,
  total,
  playing,
  ready,
  onToggle,
  onPrev,
  onNext,
  onReplay,
}: Options) {
  // ---- 元数据：锁屏卡片上的标题 / 副标题 / 图标
  useEffect(() => {
    if (!supported()) return
    const ms = navigator.mediaSession

    if (!track) {
      ms.metadata = null
      ms.playbackState = 'none'
      return
    }

    // 标题用当前句（用户最关心「现在听到哪句」），副标题带上素材名和进度
    const title = sentence?.en ?? track.title
    const artist = `${track.title} · ${index + 1}/${total}`

    try {
      ms.metadata = new MediaMetadata({
        title,
        artist,
        album: 'Elon on Repeat',
        artwork: [
          // 系统会按需要的密度挑一张，两个尺寸覆盖锁屏和通知栏
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      })
    } catch {
      // 极老的浏览器有 mediaSession 但没有 MediaMetadata 构造器
    }
  }, [track, sentence, index, total])

  // ---- 播放状态：锁屏按钮的 ▶ / ❚❚ 图标由它决定
  useEffect(() => {
    if (!supported()) return
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  }, [playing])

  // ---- 动作：每次渲染都换新闭包，handler 里直接调最新的那个
  //
  // 用 ref 存回调会多一层间接，而这个 effect 的依赖很轻（不存在每秒重建的
  // 值），直接依赖回调本身更直白 —— 把回调都用 useCallback 稳住即可。
  useEffect(() => {
    if (!supported()) return
    const ms = navigator.mediaSession
    const actions: Array<[MediaSessionAction, () => void]> = [
      ['play', onToggle],
      ['pause', onToggle],
      ['previoustrack', onPrev],
      ['nexttrack', onNext],
      // 耳机线控的「上一曲双击」在多数系统上映射成 seekbackward
      ['seekbackward', onReplay],
      ['stop', onToggle],
    ]

    for (const [action, handler] of actions) {
      try {
        ms.setActionHandler(action, ready ? handler : null)
      } catch {
        // 不支持的 action 会抛 —— 逐个 try，别让一个失败拖累其余
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          ms.setActionHandler(action, null)
        } catch {
          /* 同上 */
        }
      }
    }
  }, [onToggle, onPrev, onNext, onReplay, ready])
}
