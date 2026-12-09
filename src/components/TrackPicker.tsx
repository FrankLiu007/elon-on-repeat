import { useCallback, useMemo, useState } from 'react'
import type { TrackMeta } from '../types'
import { LANG_LABEL, TRANS_LANGS } from '../types'
import type { ThemePref } from '../theme'
import { SettingsMenu } from './SettingsMenu'
import { lsIndexKey, readItem } from '../storage'
import { useT, type TFn, type UiLang } from '../i18n'

interface Props {
  entries: TrackMeta[]
  onPick: (id: string) => void
  theme: ThemePref
  onTheme: (pref: ThemePref) => void
  uiLang: UiLang
  onChangeUiLang: (l: UiLang) => void
  /** 收藏夹入口 */
  favoriteCount: number
  onOpenFavorites: () => void
  /** 置顶的素材 id，最近的在前 */
  pinned: string[]
  onTogglePin: (id: string) => void
}

const fmtSize = (t: TFn, b: number) =>
  b ? `${(b / 1048576).toFixed(1)} MB` : t('noAudio')
const fmtMin = (t: TFn, s: number | null) => (s ? t('minutes', { n: Math.round(s / 60) }) : '')

/** 语言徽标：中文 · 法 · 德 · 俄 · 西（语言用自称，不跟界面语言走） */
function langBadges(t: TFn, languages: string[] | undefined) {
  const list = TRANS_LANGS.filter((l) => languages?.includes(l))
  if (!list.length) return t('onlyEnglish')
  return list.map((l) => LANG_LABEL[l]).join(' · ')
}

/**
 * 上次听到第几句。第 1 句（= 没听过）不显示 ——
 * 否则每一条都挂一句「接着听 · 第 1 句」，反而成了噪音。
 */
function progressLabel(t: TFn, index: number, count: number): string | null {
  if (!Number.isFinite(index) || index <= 0 || count <= 0) return null
  // 素材重新生成后句子数可能变少，进度会越界
  return t('resumeAt', { n: Math.min(index, count - 1) + 1 })
}

/** 列表里的一行：主按钮 + 右侧图钉 */
function TrackRow({
  entry,
  progress,
  pinned,
  onPick,
  onTogglePin,
}: {
  entry: TrackMeta
  /** 「接着听 · 第 N 句」，没听过就是 null */
  progress: string | null
  pinned: boolean
  onPick: (id: string) => void
  onTogglePin: (id: string) => void
}) {
  const t = useT()
  const meta = [
    entry.date,
    t('sentenceCount', { n: entry.sentenceCount }),
    fmtMin(t, entry.durationSec),
    fmtSize(t, entry.audioBytes),
    langBadges(t, entry.languages),
  ].filter(Boolean)

  return (
    <li className="picker__row">
      {/* 行本身不能再是 <button> —— 里面还要放图钉按钮，button 不能嵌套 */}
      <button type="button" className="picker__item" onClick={() => onPick(entry.id)}>
        <span className="picker__title">{entry.title}</span>
        <span className="picker__meta">{meta.join(' · ')}</span>
        {progress && <span className="picker__progress">{progress}</span>}
      </button>
      <button
        type="button"
        className={`picker__pin${pinned ? ' picker__pin--on' : ''}`}
        onClick={() => onTogglePin(entry.id)}
        aria-pressed={pinned}
        aria-label={t(pinned ? 'unpinTrack' : 'pinTrack', { title: entry.title })}
        title={pinned ? t('unpin') : t('pinToTop')}
      >
        📌
      </button>
    </li>
  )
}

export function TrackPicker({
  entries,
  onPick,
  theme,
  onTheme,
  uiLang,
  onChangeUiLang,
  favoriteCount,
  onOpenFavorites,
  pinned,
  onTogglePin,
}: Props) {
  const t = useT()
  const [q, setQ] = useState('')

  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries])
  const pinnedSet = useMemo(() => new Set(pinned), [pinned])

  // 置顶区按置顶顺序（最近的在前）；素材已经不在库里就跳过
  const pinnedEntries = useMemo(
    () => pinned.map((id) => byId.get(id)).filter((e): e is TrackMeta => !!e),
    [pinned, byId],
  )

  const needle = q.trim().toLowerCase()
  const matches = useCallback(
    (e: TrackMeta) => !needle || e.title.toLowerCase().includes(needle),
    [needle],
  )

  // 「接着听 · 第 N 句」—— 列表每次进入时才挂载，读一次 localStorage 就够，
  // 不必每行各读一遍（251 条素材就是 251 次同步读）
  const progressById = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of entries) {
      const label = progressLabel(t, Number(readItem(lsIndexKey(e.id))), e.sentenceCount)
      if (label) map.set(e.id, label)
    }
    return map
  }, [entries, t])

  // 主列表排除置顶的那些 —— 否则同一场在上面和下面各出现一次
  const restEntries = useMemo(
    () => entries.filter((e) => !pinnedSet.has(e.id) && matches(e)),
    [entries, pinnedSet, matches],
  )

  // 搜索框管整个列表，置顶区也跟着过滤 —— 只剩置顶区不听话的话，
  // 会出现「明明写着没有匹配，下面却还挂着两条」的怪状态
  const pinnedShown = useMemo(() => pinnedEntries.filter(matches), [pinnedEntries, matches])

  const noMatch = !!needle && restEntries.length === 0 && pinnedShown.length === 0

  const showSearch = entries.length > 6

  return (
    <div className="picker">
      <header className="picker__head">
        <div className="picker__head-row">
          <div className="picker__brand">
            {/* 完整 logo 缩小显示 —— 图标就是这张图栅格化出来的（npm run icons），
                这里只是按显示尺寸再缩一次，不裁切、不改构图 */}
            <img className="picker__brand-mark" src="icons/logo-mark.png" alt="" width={72} height={72} />
            <h1>Elon on Repeat</h1>
          </div>
          <div className="picker__head-actions">
            <button
              type="button"
              className="picker__fav"
              onClick={onOpenFavorites}
              aria-label={t('favoritesAria', { n: favoriteCount })}
              title={t('favorites')}
            >
              ★ {t('favorites')}
              {favoriteCount > 0 && <span className="head__badge">{favoriteCount}</span>}
            </button>
            <SettingsMenu
              theme={theme}
              onTheme={onTheme}
              uiLang={uiLang}
              onUiLang={onChangeUiLang}
            />
          </div>
        </div>
        <p>{t('appTagline')}</p>
        {showSearch && (
          <input
            className="picker__search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchAria')}
          />
        )}
      </header>

      {entries.length === 0 && (
        <div className="picker__empty">
          <p>{t('emptyLibrary')}</p>
          <p className="dim">{t('emptyLibraryHint')}</p>
        </div>
      )}

      {pinnedShown.length > 0 && (
        <>
          <div className="picker__section">
            <span>{t('sectionPinned')}</span>
            <span className="picker__count">{pinnedShown.length}</span>
          </div>
          <ul className="picker__list picker__list--pinned">
            {pinnedShown.map((e) => (
              <TrackRow
                key={e.id}
                entry={e}
                progress={progressById.get(e.id) ?? null}
                pinned
                onPick={onPick}
                onTogglePin={onTogglePin}
              />
            ))}
          </ul>
        </>
      )}

      {entries.length > 0 && (restEntries.length > 0 || !needle) && (
        <div className="picker__section">
          {/* 主列表永远排除已置顶的那些，所以只要存在置顶就写「其他」 */}
          <span>{pinnedEntries.length ? t('sectionOthers') : t('sectionAll')}</span>
          <span className="picker__count">{restEntries.length}</span>
        </div>
      )}

      {restEntries.length > 0 && (
        <ul className="picker__list">
          {restEntries.map((e) => (
            <TrackRow
              key={e.id}
              entry={e}
              progress={progressById.get(e.id) ?? null}
              pinned={pinnedSet.has(e.id)}
              onPick={onPick}
              onTogglePin={onTogglePin}
            />
          ))}
        </ul>
      )}

      {noMatch && <p className="picker__empty">{t('noMatch')}</p>}
    </div>
  )
}
