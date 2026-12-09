/** 支持的语言：源语言 + 译文 */
export type Lang = 'en' | 'zh' | 'fr' | 'de' | 'ru' | 'es'

/** 译文语言（不含源语言） */
export type TransLang = Exclude<Lang, 'en'>

export interface Sentence {
  i: number
  start: number
  end: number
  en: string
  /** 译文：按语言索引，旧数据里只有 zh 会被归一化到这里 */
  tr?: Partial<Record<TransLang, string>>
  speaker: string | null
}

/** 这场素材的音频来源 */
export type AudioSource = 'local' | 'youtube' | 'none'

/** 用户为某场素材选的音源 */
export type SourcePref = 'local' | 'youtube'

/** 播放模式：单句循环 / 整篇连播 */
export type Mode = 'single' | 'continuous'

export interface Track {
  id: string
  title: string
  date: string
  sourceUrl: string | null
  audio: string | null
  /** YouTube 视频 id —— 有它就能用内嵌播放器播，不用下载音频 */
  ytId?: string | null
  audioBytes: number
  durationSec: number | null
  /**
   * 时间轴校正系数。
   *
   * 少数场次里，YouTube 上的视频比源站对齐时用的版本短（剪掉了片头之类），
   * 这时两种音源的时间戳都要乘上这个系数才落得到音轨里。
   * 正常是 1 或不存在。
   */
  timeScale?: number
  languages: Lang[]
  bilingual: boolean
  sentenceCount: number
  orphans: number
  sentences: Sentence[]
}

export interface TrackMeta {
  id: string
  title: string
  date: string
  audio: string | null
  /** YouTube 视频 id */
  ytId?: string | null
  audioBytes: number
  durationSec: number | null
  sentenceCount: number
  languages: Lang[]
  bilingual: boolean
}

export interface Library {
  generatedAt: string
  entries: TrackMeta[]
}

/**
 * 收藏的一句。
 *
 * 文本和位置都存成快照 —— 素材重新生成后句子索引可能漂移，
 * 收藏夹里照样读得出来；跳转时再按 index 落到当前素材上。
 */
export interface Favorite {
  /** `${trackId}#${index}`，天然去重 */
  id: string
  trackId: string
  trackTitle: string
  date: string
  index: number
  en: string
  /** 收藏当时这一句已有的全部译文 */
  tr?: Partial<Record<TransLang, string>>
  start: number
  end: number
  addedAt: number
}

/** 语言的自称，用在切换按钮上 */
export const LANG_LABEL: Record<Lang, string> = {
  en: 'English',
  zh: '中文',
  fr: 'Français',
  de: 'Deutsch',
  ru: 'Русский',
  es: 'Español',
}

/** 译文语言顺序 */
export const TRANS_LANGS: TransLang[] = ['zh', 'fr', 'de', 'ru', 'es']

/**
 * 这场素材用哪种音源。
 * 优先本地 opus（下载好的，不依赖网络）；没有本地音频但有 YouTube 视频 id
 * 就用内嵌播放器；两者都没有就只能看字幕。
 */
export function audioSource(t: {
  audio: string | null
  ytId?: string | null
}): AudioSource {
  if (t.audio) return 'local'
  if (t.ytId) return 'youtube'
  return 'none'
}
