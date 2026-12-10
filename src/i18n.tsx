/**
 * 界面文案的多语言层。
 *
 * 只关心「界面语言」，跟素材里的字幕译文（types.ts 的 TransLang）是两件事：
 *   - 字幕译文来自素材 JSON，逐句切换，不影响播放；
 *   - 界面语言是用户偏好，整页文案跟着换，存在 prefs 里。
 *
 * 词条以中文为基准表（键的集合由它决定），英文必须写全 —— 漏键会编译报错。
 * 以后加语言时：照 EN 复制一份，加进 DICT / UI_LANGS 即可。
 *
 * 组件用 useT()，它从 context 拿当前语言；data.ts / yt.ts 这类非组件代码
 * 抛的是 I18nError（只是把词条 key 包一层），界面层再用 errorText() 翻译，
 * 这样切语言时连报错文案都会跟着换。
 */
import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react'
import { LANG_LABEL } from './types'

/** 支持的界面语言 */
export type UiLang = 'zh' | 'en'

/** 切换按钮的轮换顺序 */
export const UI_LANGS: UiLang[] = ['zh', 'en']

/**
 * 界面语言的自称。用语言自己的写法，不跟当前界面语言翻译 ——
 * 这样任何界面语言下用户都认得出「中 / English」。
 */
export const UI_LANG_LABEL: Record<UiLang, string> = {
  zh: LANG_LABEL.zh,
  en: LANG_LABEL.en,
}

/** 词条变量：`{n}` / `{title}` 这种占位符 */
export type Vars = Record<string, string | number>

const ZH = {
  // ---- 通用
  appTagline: '听 Elon 说英语 · 一句一句反复听',  favorites: '收藏',
  favoritesAria: '收藏夹（{n} 句）',
  sentenceCount: '{n} 句',
  minutes: '{n} 分钟',
  noAudio: '无音频',
  onlyEnglish: '仅英文',
  loadFailed: '加载失败',

  // ---- 素材列表
  searchPlaceholder: '按标题过滤素材',
  searchAria: '搜索素材',
  emptyLibrary: '还没有素材。',
  emptyLibraryHint: '运行 `npm run data <id>` 生成。',
  sectionPinned: '置顶',
  sectionOthers: '其他素材',
  sectionAll: '全部素材',
  noMatch: '没有匹配的素材。',
  pinToTop: '置顶到最上面',
  unpin: '取消置顶',
  pinTrack: '置顶《{title}》',
  unpinTrack: '取消置顶《{title}》',
  /** 列表里的「接着听」提示 */
  resumeAt: '接着听 · 第 {n} 句',

  // ---- 播放页
  backToList: '‹ 列表',
  sourceLocal: '本地音频',
  sourceYouTube: 'YouTube 内嵌',
  sourceNone: '无音源',
  switchSource: '点击切换音源',
  noSource: '这场没有可播放的音源',
  singleSource: '这场只有一种音源',
  pinThisTrack: '置顶这场素材',
  unpinThisTrack: '取消置顶这场素材',
  pinToTopLong: '置顶到列表最上面',
  favAdd: '收藏本句',
  favRemove: '取消收藏本句',
  favAddHint: '收藏这句（F）',
  favRemoveHint: '取消收藏（F）',

  // ---- 控件
  mode: '模式',
  modeSingle: '单句循环',
  modeContinuous: '整篇连播',
  /** 紧凑控件条上的短标签：一行放得下 */
  modeSingleShort: '单句',
  modeContinuousShort: '连播',
  speed: '速度',
  loopGap: '循环间隔',
  gapSeamless: '无缝',
  display: '显示',
  textOn: '文本开',
  blind: '盲听',
  playOptions: '播放选项',

  // ---- 播放条
  prev: '上一句',
  replay: '重听本句',
  play: '播放',
  pause: '暂停',
  next: '下一句',

  // ---- 字幕列表
  blindTitle: '盲听模式',
  blindSub: '文本已隐藏 · 在「显示」里切回文本',
  playFromHere: '从这里播放',

  // ---- 收藏夹
  back: '‹ 返回',
  favTitle: '★ 收藏夹',
  favMatched: '匹配 {n} 句',
  favJumpHint: '点一句跳回原素材继续听',
  favFilterPlaceholder: '按句子或素材名过滤',
  favFilterAria: '过滤收藏',
  favEmpty: '还没有收藏。',
  favEmptyHint: '播放时点句子右边的 ☆，或按 F 收藏当前句。',
  favNoMatch: '没有匹配的句子。',
  favJumpTitle: '跳回这一句继续听',
  favPos: '第 {n} 句',
  favLangHint: '译文按当前显示语言（{lang}）展示',

  // ---- 视频区
  mediaNone: '这场没有可播放的音源',
  mediaNoneHint: '字幕仍可翻看',
  ytLoading: '正在加载 YouTube 播放器…',

  // ---- 设备兼容
  audioUnsupported: '这台设备播不了本地音频',
  audioUnsupportedHint:
    '素材是 Ogg Opus 格式，iOS / iPadOS 需要 18.4 及以上（macOS 需要 15.4 及以上）。升级系统后重试，或改用这台素材的 YouTube 内嵌音源。',
  audioUnsupportedDevice: '当前环境：{platform}',

  // ---- 主题 / 界面语言（设置菜单）
  settings: '设置',
  theme: '主题',
  themeSystem: '跟随系统',
  themeLight: '浅色',
  themeDark: '深色',
  uiLang: '界面语言',

  // ---- PWA 更新提示
  updateAvailable: '有新版本',
  updateApply: '更新',
  updateLater: '稍后再说',
  updateHint: '更新会刷新页面，听读进度都已保存',

  // ---- 安装到主屏幕
  install: '安装到主屏幕',
  installHint: '像 App 一样全屏打开，可离线听',
  installIosHint: '点浏览器底部的「分享」按钮，选「添加到主屏幕」',
  installDone: '已安装',

  // ---- 报错（非组件代码也会用，见 setUiLang）
  errLibrary: '加载素材索引失败：data/index.json 和 demo/index.json 都读不到',
  errTrack: '加载 {id} 失败：data/ 和 demo/ 里都没有这场素材',
  ytNotReady: 'YouTube IFrame API 未就绪',
  ytTimeout: '加载 YouTube IFrame API 超时（可能被网络或防火墙拦截）',
  ytErrParam: '参数错误（视频 id 不对）',
  ytErrHtml5: 'HTML5 播放被拒',
  ytErrNotFound: '视频不存在或已下架',
  ytErrNotEmbeddable: '该视频不允许嵌入播放',
  ytErrUnknown: '未知错误（code={code}）',
} as const

export type MsgKey = keyof typeof ZH


/** 译文表：键必须跟中文表一致，少一个就编译不过 */
const EN: Record<MsgKey, string> = {
  appTagline: 'Listen to Elon in English, one sentence at a time',
  favorites: 'Favorites',
  favoritesAria: 'Favorites ({n} sentences)',
  sentenceCount: '{n} sentences',
  minutes: '{n} min',
  noAudio: 'No audio',
  onlyEnglish: 'English only',
  loadFailed: 'Failed to load',

  searchPlaceholder: 'Filter by title',
  searchAria: 'Search tracks',
  emptyLibrary: 'No tracks yet.',
  emptyLibraryHint: 'Run `npm run data <id>` to generate one.',
  sectionPinned: 'Pinned',
  sectionOthers: 'Other tracks',
  sectionAll: 'All tracks',
  noMatch: 'No matching tracks.',
  pinToTop: 'Pin to top',
  unpin: 'Unpin',
  pinTrack: 'Pin “{title}”',
  unpinTrack: 'Unpin “{title}”',
  resumeAt: 'Resume · sentence {n}',

  backToList: '‹ List',
  sourceLocal: 'Local audio',
  sourceYouTube: 'YouTube embed',
  sourceNone: 'No audio',
  switchSource: 'Click to switch audio source',
  noSource: 'This track has no playable audio',
  singleSource: 'This track only has one audio source',
  pinThisTrack: 'Pin this track',
  unpinThisTrack: 'Unpin this track',
  pinToTopLong: 'Pin to the top of the list',
  favAdd: 'Favorite this sentence',
  favRemove: 'Remove from favorites',
  favAddHint: 'Favorite this sentence (F)',
  favRemoveHint: 'Remove from favorites (F)',

  mode: 'Mode',
  modeSingle: 'Sentence loop',
  modeContinuous: 'Play all',
  /** short labels for the compact controls bar: fit in one row */
  modeSingleShort: '1× sentence',
  modeContinuousShort: 'All',
  speed: 'Speed',
  loopGap: 'Gap',
  gapSeamless: 'None',
  display: 'Text',
  textOn: 'Text on',
  blind: 'Blind',
  playOptions: 'Playback options',

  prev: 'Previous sentence',
  replay: 'Replay this sentence',
  play: 'Play',
  pause: 'Pause',
  next: 'Next sentence',

  blindTitle: 'Blind listening',
  blindSub: 'Text hidden · switch back in Display',
  playFromHere: 'Play from here',

  back: '‹ Back',
  favTitle: '★ Favorites',
  favMatched: '{n} matched',
  favJumpHint: 'Tap a sentence to jump back to its track',
  favFilterPlaceholder: 'Filter by sentence or track',
  favFilterAria: 'Filter favorites',
  favEmpty: 'No favorites yet.',
  favEmptyHint: 'While playing, tap the ☆ on a sentence or press F.',
  favNoMatch: 'No matching sentences.',
  favJumpTitle: 'Jump back to this sentence',
  favPos: 'Sentence {n}',
  favLangHint: 'Translations shown in the current display language ({lang})',

  mediaNone: 'This track has no playable audio',
  mediaNoneHint: 'You can still read the transcript',
  ytLoading: 'Loading the YouTube player…',

  audioUnsupported: 'This device cannot play local audio',
  audioUnsupportedHint:
    'The audio is Ogg Opus, which iOS / iPadOS supports from 18.4 and macOS from 15.4. Update your system, or switch this track to its YouTube embed.',
  audioUnsupportedDevice: 'Current environment: {platform}',

  settings: 'Settings',
  theme: 'Theme',
  themeSystem: 'System',
  themeLight: 'Light',
  themeDark: 'Dark',
  uiLang: 'Interface language',

  updateAvailable: 'Update available',
  updateApply: 'Update',
  updateLater: 'Not now',
  updateHint: 'Updating reloads the page; your progress is saved',

  install: 'Install app',
  installHint: 'Open full screen like a native app, works offline',
  installIosHint: 'Tap Share in Safari, then “Add to Home Screen”',
  installDone: 'Installed',

  errLibrary:
    'Failed to load the index: neither data/index.json nor demo/index.json could be read',
  errTrack: 'Failed to load {id}: not found in data/ or demo/',
  ytNotReady: 'YouTube IFrame API is not ready',
  ytTimeout: 'Timed out loading the YouTube IFrame API (blocked by network or firewall?)',
  ytErrParam: 'Bad parameter (wrong video id)',
  ytErrHtml5: 'HTML5 playback refused',
  ytErrNotFound: 'Video not found or removed',
  ytErrNotEmbeddable: 'This video cannot be embedded',
  ytErrUnknown: 'Unknown error (code={code})',
}

const DICT: Record<UiLang, Record<MsgKey, string>> = { zh: ZH, en: EN }

/** 填占位符：`{n}` / `{title}` */
function fill(template: string, vars?: Vars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  )
}

export type TFn = (key: MsgKey, vars?: Vars) => string

/** 按语言造一个 t()。组件用 useT()，App 这类「provider 外面」的地方直接用它 */
export function makeT(lang: UiLang): TFn {
  const dict = DICT[lang] ?? ZH
  return (key, vars) => fill(dict[key] ?? ZH[key] ?? key, vars)
}


export function isUiLang(v: unknown): v is UiLang {
  return typeof v === 'string' && (UI_LANGS as string[]).includes(v)
}

/**
 * 首次访问时按浏览器语言猜一个：中文环境用中文，其余一律英文。
 * 猜错了点一下按钮就能切，所以不必做得更细。
 */
export function detectUiLang(): UiLang {
  if (typeof navigator === 'undefined') return 'zh'
  const tags = navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const tag of tags) {
    if (!tag) continue
    return tag.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  }
  return 'zh'
}

export function nextUiLang(lang: UiLang): UiLang {
  const i = UI_LANGS.indexOf(lang)
  return UI_LANGS[(i + 1) % UI_LANGS.length]
}

// ---------------------------------------------------------------------------
// 非组件代码抛的错
//
// data.ts / yt.ts 不跑在 React 里，拿不到 context，但它们要抛错误文案。
// 做法：抛 I18nError（只包一个词条 key + 变量），界面层渲染时再翻译 ——
// 这样切语言时连报错文案都跟着换，而不是停在抛错那一刻的语言上。
// ---------------------------------------------------------------------------

export class I18nError extends Error {
  readonly key: MsgKey
  readonly vars?: Vars

  constructor(key: MsgKey, vars?: Vars) {
    super(key)
    this.name = 'I18nError'
    this.key = key
    this.vars = vars
  }
}

/** 把任意异常翻成当前语言的文案 */
export function errorText(err: unknown, t: TFn): string {
  if (err instanceof I18nError) return t(err.key, err.vars)
  return err instanceof Error ? err.message : String(err)
}

// ---------------------------------------------------------------------------
// 组件接入
// ---------------------------------------------------------------------------

const I18nContext = createContext<TFn>(makeT('zh'))

/** 顶层包一层，语言变了整个子树重新渲染 */
export function I18nProvider({ lang, children }: { lang: UiLang; children: ReactNode }) {
  const t = useMemo(() => makeT(lang), [lang])
  return createElement(I18nContext.Provider, { value: t }, children)
}

/** 组件里用这个拿 t() */
export function useT(): TFn {
  return useContext(I18nContext)
}

/**
 * 语言名 / 主题名这类「随界面语言翻译的标签」也放这里，
 * 免得各组件各写一份 Record。
 */
export const THEME_KEY = {
  system: 'themeSystem',
  light: 'themeLight',
  dark: 'themeDark',
} as const satisfies Record<string, MsgKey>

