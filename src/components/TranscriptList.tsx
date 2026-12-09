import { useEffect, useRef } from 'react'
import type { Sentence, TransLang } from '../types'
import { favoriteId } from '../favorites'
import { useT } from '../i18n'

interface Props {
  sentences: Sentence[]
  index: number
  onPick: (i: number) => void
  showText: boolean
  transLang: TransLang | null
  /** 已收藏的句子集合（`trackId#index`），只为高亮星标 */
  favoriteIds: ReadonlySet<string>
  trackId: string
  onToggleFavorite: (s: Sentence) => void
}

export function TranscriptList({
  sentences,
  index,
  onPick,
  showText,
  transLang,
  favoriteIds,
  trackId,
  onToggleFavorite,
}: Props) {
  const t = useT()
  const activeRef = useRef<HTMLDivElement | null>(null)

  // 当前句滚到视野中间
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [index])

  if (!showText) {
    return (
      <div className="blind">
        <div className="blind__hint">{t('blindTitle')}</div>
        <div className="blind__sub">{t('blindSub')}</div>
      </div>
    )
  }

  return (
    <div className="transcript">
      {sentences.map((s) => {
        const active = s.i === index
        const tr = transLang ? s.tr?.[transLang] : undefined
        const starred = favoriteIds.has(favoriteId(trackId, s.i))
        // 整行是 div，点击区域和星标是两个并列的 button —— 不能嵌套 button
        return (
          <div
            key={s.i}
            ref={active ? activeRef : null}
            className={`line${active ? ' line--active' : ''}${starred ? ' line--starred' : ''}`}
          >
            <button
              type="button"
              className="line__main"
              onClick={() => onPick(s.i)}
              title={active ? t('replay') : t('playFromHere')}
            >
              {s.speaker && <span className="line__speaker">{s.speaker}</span>}
              <span className="line__en">{s.en}</span>
              {tr && (
                <span className="line__tr" lang={transLang ?? undefined}>
                  {tr}
                </span>
              )}
            </button>
            <button
              type="button"
              className="line__star"
              onClick={() => onToggleFavorite(s)}
              aria-label={starred ? t('favRemove') : t('favAdd')}
              aria-pressed={starred}
              title={starred ? t('favRemoveHint') : t('favAddHint')}
            >
              {starred ? '★' : '☆'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
