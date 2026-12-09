import { useMemo, useState } from 'react'
import type { Favorite, TransLang } from '../types'
import { LANG_LABEL } from '../types'
import type { ThemePref } from '../theme'
import { SettingsMenu } from './SettingsMenu'
import { useT, type UiLang } from '../i18n'

interface Props {
  favorites: Favorite[]
  theme: ThemePref
  onTheme: (pref: ThemePref) => void
  uiLang: UiLang
  onChangeUiLang: (l: UiLang) => void
  /** 跳回原素材的那一句继续听 */
  onOpen: (fav: Favorite) => void
  onRemove: (id: string) => void
  onBack: () => void
  /** 当前偏好的译文语言，用来看译文 */
  transLang: TransLang | null
}

/** 收藏夹：按素材分组，可按文本 / 素材名过滤 */
export function FavoritesView({
  favorites,
  theme,
  onTheme,
  uiLang,
  onChangeUiLang,
  onOpen,
  onRemove,
  onBack,
  transLang,
}: Props) {
  const t = useT()
  const [q, setQ] = useState('')

  // 倒序：最近收的排最前；同一素材的句子归到一组（不依赖落盘顺序）
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const hit = (f: Favorite) => {
      if (!needle) return true
      if (f.trackTitle.toLowerCase().includes(needle)) return true
      if (f.en.toLowerCase().includes(needle)) return true
      return Object.values(f.tr ?? {}).some((t) => t.toLowerCase().includes(needle))
    }
    const sorted = [...favorites].filter(hit).sort((a, b) => b.addedAt - a.addedAt)

    // Map 保持插入顺序 = 每组里最近一句的收藏时间倒序
    const byTrack = new Map<
      string,
      { trackId: string; title: string; date: string; items: Favorite[] }
    >()
    for (const f of sorted) {
      const g = byTrack.get(f.trackId)
      if (g) g.items.push(f)
      else
        byTrack.set(f.trackId, {
          trackId: f.trackId,
          title: f.trackTitle,
          date: f.date,
          items: [f],
        })
    }
    return [...byTrack.values()]
  }, [favorites, q])

  const shown = groups.reduce((n, g) => n + g.items.length, 0)

  return (
    <div className="picker favs">
      <header className="picker__head">
        <div className="picker__head-row">
          <button type="button" className="head__back" onClick={onBack}>
            {t('back')}
          </button>
          <div className="picker__head-actions">
            <SettingsMenu
              theme={theme}
              onTheme={onTheme}
              uiLang={uiLang}
              onUiLang={onChangeUiLang}
            />
          </div>
        </div>
        <h1>{t('favTitle')}</h1>
        <p>
          {t('sentenceCount', { n: favorites.length })}
          {q.trim() && ` · ${t('favMatched', { n: shown })}`}
          {' · '}
          {t('favJumpHint')}
        </p>
        {favorites.length > 0 && (
          <input
            className="favs__search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('favFilterPlaceholder')}
            aria-label={t('favFilterAria')}
          />
        )}
      </header>

      {favorites.length === 0 && (
        <div className="picker__empty">
          <p>{t('favEmpty')}</p>
          <p className="dim">{t('favEmptyHint')}</p>
        </div>
      )}

      {favorites.length > 0 && shown === 0 && (
        <div className="picker__empty">
          <p>{t('favNoMatch')}</p>
        </div>
      )}

      {groups.map((g) => (
        <section key={`${g.trackId}`} className="favs__group">
          <div className="favs__group-head">
            <span className="favs__group-title">{g.title}</span>
            <span className="favs__group-meta">
              {g.date} · {t('sentenceCount', { n: g.items.length })}
            </span>
          </div>
          <ul className="favs__list">
            {g.items.map((f) => {
              const tr = transLang ? f.tr?.[transLang] : undefined
              return (
                <li key={f.id} className="favs__item">
                  <button
                    type="button"
                    className="favs__open"
                    onClick={() => onOpen(f)}
                    title={t('favJumpTitle')}
                  >
                    <span className="favs__en">{f.en}</span>
                    {tr && (
                      <span className="favs__tr" lang={transLang ?? undefined}>
                        {tr}
                      </span>
                    )}
                    <span className="favs__pos">{t('favPos', { n: f.index + 1 })}</span>
                  </button>
                  <button
                    type="button"
                    className="favs__del"
                    onClick={() => onRemove(f.id)}
                    aria-label={t('favRemove')}
                    title={t('favRemove')}
                  >
                    ★
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {transLang && favorites.length > 0 && (
        <p className="favs__hint">{t('favLangHint', { lang: LANG_LABEL[transLang] })}</p>
      )}
    </div>
  )
}
