import type { ReactNode } from 'react'
import type { Mode, TransLang } from '../types'
import type { ThemePref } from '../theme'
import { Controls } from './Controls'
import { PlayerBar } from './PlayerBar'
import { SettingsMenu } from './SettingsMenu'
import { TranscriptList } from './TranscriptList'
import type { Sentence } from '../types'
import { errorText, useT, type UiLang } from '../i18n'
import { platformHint } from '../platform'

interface Props {
  title: string
  /** 音源类型，决定视频区怎么显示 */
  source: 'local' | 'youtube' | 'none'
  /** 视频区（YouTube 挂载点 / 提示），本地音频时传 null */
  media: ReactNode
  /** 音源提示文案，比如「YouTube 内嵌」 */
  sourceLabel: string
  /** 两种音源都可用时才能切换 */
  canSwitchSource: boolean
  onSwitchSource: () => void

  theme: ThemePref
  onTheme: (pref: ThemePref) => void
  /** 界面语言 + 切换 */
  uiLang: UiLang
  onChangeUiLang: (l: UiLang) => void

  /** 收藏夹入口：已收藏条数 */
  favoriteCount: number
  onOpenFavorites: () => void
  /** 这场素材是否已置顶 */
  pinned: boolean
  onTogglePin: () => void

  sentences: Sentence[]
  sentence: Sentence | null
  /** 当前句是否已收藏 */
  starred: boolean
  onToggleFavorite: () => void
  /** 已收藏的句子集合（`trackId#index`），列表里点亮星标 */
  favoriteIds: ReadonlySet<string>
  trackId: string
  onToggleFavoriteSentence: (s: Sentence) => void
  index: number
  total: number
  playing: boolean
  ready: boolean
  /** 原始异常，渲染时才按当前界面语言翻译 */
  error: unknown

  rate: number
  mode: Mode
  loopGap: number
  showText: boolean
  transLang: TransLang | null
  transLangs: TransLang[]
  /** 当前音源支持的倍速档位 */
  rates: number[]
  /**
   * 这台设备播不了 Ogg Opus（老 iOS）。true 时在视频区位置显示说明，
   * 播放控件一并禁用 —— 让用户知道是格式问题，不是播放器坏了。
   */
  audioUnsupported?: boolean
  onRate: (r: number) => void
  onMode: (m: Mode) => void
  onLoopGap: (g: number) => void
  onToggleText: () => void
  onTransLang: (l: TransLang | null) => void
  onToggle: () => void
  onPrev: () => void
  onNext: () => void
  onReplay: () => void
  onPick: (i: number) => void
  onBack: () => void
}

/**
 * 播放视图 —— 本地音频和 YouTube 内嵌共用同一套界面。
 * 两种音源的差别只在 media 这一块，控件和字幕完全一致。
 */
export function PlayerScreen({
  title,
  source,
  media,
  sourceLabel,
  canSwitchSource,
  onSwitchSource,
  theme,
  onTheme,
  uiLang,
  onChangeUiLang,
  favoriteCount,
  onOpenFavorites,
  pinned,
  onTogglePin,
  sentences,
  sentence,
  starred,
  onToggleFavorite,
  favoriteIds,
  trackId,
  onToggleFavoriteSentence,
  index,
  total,
  playing,
  ready,
  error,
  rate,
  mode,
  loopGap,
  showText,
  transLang,
  transLangs,
  rates,
  audioUnsupported = false,
  onRate,
  onMode,
  onLoopGap,
  onToggleText,
  onTransLang,
  onToggle,
  onPrev,
  onNext,
  onReplay,
  onPick,
  onBack,
}: Props) {
  const t = useT()
  const trText = transLang ? sentence?.tr?.[transLang] : undefined
  const errText = error ? errorText(error, t) : null

  const sourceTitle = canSwitchSource
    ? t('switchSource')
    : source === 'none'
      ? t('noSource')
      : t('singleSource')

  return (
    <div className="app">
      <header className="head">
        <button type="button" className="head__back" onClick={onBack}>
          {t('backToList')}
        </button>
        <div className="head__title" title={title}>
          {title}
        </div>
        <button
          type="button"
          className="head__source"
          data-source={source}
          onClick={onSwitchSource}
          disabled={!canSwitchSource}
          title={sourceTitle}
        >
          {sourceLabel}
          {canSwitchSource && <span className="head__switch">⇄</span>}
        </button>
        <button
          type="button"
          className="head__icon head__fav"
          onClick={onOpenFavorites}
          aria-label={t('favoritesAria', { n: favoriteCount })}
          title={t('favoritesAria', { n: favoriteCount })}
        >
          ★
          {favoriteCount > 0 && <span className="head__badge">{favoriteCount}</span>}
        </button>
        <button
          type="button"
          className={`head__icon head__pin${pinned ? ' head__pin--on' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          aria-label={pinned ? t('unpinThisTrack') : t('pinThisTrack')}
          title={pinned ? t('unpin') : t('pinToTopLong')}
        >
          📌
        </button>
        <SettingsMenu
          theme={theme}
          onTheme={onTheme}
          uiLang={uiLang}
          onUiLang={onChangeUiLang}
        />
      </header>

      {/* 唯一的滚动容器：视频排在最前面跟着一起滚走，当前句 + 参数条吸顶，
          字幕行从吸顶区下方滚过。整页只有一个滚动世界 —— 手势落在任何地方
          都是原生滚动（触屏带惯性）。 */}
      <div className="scroll">
        {/* 视频不吸顶：滚过去就腾出地方给字幕，想在听的时候看画面往上滑一下 */}
        {audioUnsupported && source === 'local' ? (
          <div className="media media--none">
            <p className="warn-strong">{t('audioUnsupported')}</p>
            <p>{t('audioUnsupportedHint')}</p>
            <p className="media__hint">{t('audioUnsupportedDevice', { platform: platformHint() })}</p>
          </div>
        ) : (
          media
        )}

        <div className="stage">
          {sentence && (
            <section className="current">
              <button
                type="button"
                className={`current__star${starred ? ' current__star--on' : ''}`}
                onClick={onToggleFavorite}
                aria-label={starred ? t('favRemove') : t('favAdd')}
                aria-pressed={starred}
                title={starred ? t('favRemoveHint') : t('favAddHint')}
              >
                {starred ? '★' : '☆'}
              </button>
              {sentence.speaker && <div className="current__speaker">{sentence.speaker}</div>}
              {showText ? (
                <>
                  <p className="current__en">{sentence.en}</p>
                  {trText && (
                    <p className="current__tr" lang={transLang ?? undefined}>
                      {trText}
                    </p>
                  )}
                </>
              ) : (
                <p className="current__blind">· · ·</p>
              )}
            </section>
          )}

          <Controls
            rate={rate}
            rates={rates}
            onRate={onRate}
            mode={mode}
            onMode={onMode}
            loopGap={loopGap}
            onLoopGap={onLoopGap}
            showText={showText}
            onToggleText={onToggleText}
            transLang={transLang}
            onTransLang={onTransLang}
            transLangs={transLangs}
          />
        </div>

        <div className="deck">
          {errText && <div className="warn">{errText}</div>}
          <TranscriptList
            sentences={sentences}
            index={index}
            onPick={onPick}
            showText={showText}
            transLang={transLang}
            favoriteIds={favoriteIds}
            trackId={trackId}
            onToggleFavorite={onToggleFavoriteSentence}
          />
        </div>
      </div>

      {/* 播放条常驻底部：不参与滚动，滚到第 800 句也还在手边 */}
      <div className="dockbar">
        <PlayerBar
          playing={playing}
          disabled={!ready}
          onToggle={onToggle}
          onPrev={onPrev}
          onNext={onNext}
          onReplay={onReplay}
          index={index}
          total={total}
        />
      </div>
    </div>
  )
}
