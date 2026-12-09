/**
 * YouTube IFrame API 的最小封装。
 *
 * 只声明我们真正用到的那几个方法，不引第三方类型包 —— 少一个依赖。
 * API 脚本来自 youtube.com，被防火墙/扩展拦掉时会超时，调用方负责兜底。
 *
 * 报错一律抛 I18nError（见 i18n.tsx），由界面层按当前界面语言渲染。
 */
import { I18nError } from './i18n'

export interface YTPlayer {
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  setPlaybackRate(rate: number): void
  getPlaybackRate(): number
  playVideo(): void
  pauseVideo(): void
  getPlayerState(): number
  destroy(): void
}

export interface YTPlayerOptions {
  videoId: string
  playerVars?: Record<string, unknown>
  events?: {
    onReady?: (e: { target: YTPlayer }) => void
    onError?: (e: { data: number }) => void
    onStateChange?: (e: { data: number }) => void
  }
}

export interface YTNamespace {
  Player: new (
    element: string | HTMLElement,
    options: YTPlayerOptions,
  ) => YTPlayer
  PlayerState?: Record<string, number>
}

/** 播放器状态码 */
export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let cached: Promise<YTNamespace> | null = null

/**
 * 加载并就绪 YouTube IFrame API。
 * 整个页面只注入一次脚本，重复调用复用同一个 Promise。
 */
export function loadYT(): Promise<YTNamespace> {
  if (cached) return cached

  cached = new Promise<YTNamespace>((resolve, reject) => {
    if (window.YT?.Player) {
      resolve(window.YT)
      return
    }

    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new I18nError('ytNotReady'))
    }

    if (!document.querySelector('script[data-yt-iframe]')) {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      tag.async = true
      tag.dataset.ytIframe = '1'
      document.head.appendChild(tag)
    }

    setTimeout(() => {
      reject(new I18nError('ytTimeout'))
    }, 20000)
  })

  // 失败后允许重试
  cached.catch(() => {
    cached = null
  })

  return cached
}

/** 播放失败时的错误码释义 —— 返回词条 key，由界面层翻译 */
export function describeYTError(code: number): I18nError {
  switch (code) {
    case 2:
      return new I18nError('ytErrParam')
    case 5:
      return new I18nError('ytErrHtml5')
    case 100:
      return new I18nError('ytErrNotFound')
    case 101:
    case 150:
      return new I18nError('ytErrNotEmbeddable')
    default:
      return new I18nError('ytErrUnknown', { code })
  }
}
