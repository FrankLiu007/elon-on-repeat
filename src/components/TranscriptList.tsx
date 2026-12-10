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
  /** 用户最后一次自己滚动的时间戳 */
  const lastUserScroll = useRef(0)
  /** 这次 index 变化是不是用户点出来的 —— 点出来的必须跳过去 */
  const picked = useRef(false)

  // 用户自己刚翻过就别抢视口：播到下一句时不该把画面硬拽回去。
  // 只要滚动容器动了就算 —— 页面只有一个滚动容器，在哪滚都是它。
  useEffect(() => {
    const scroller = activeRef.current?.closest<HTMLElement>('.scroll')
    if (!scroller) return
    const mark = () => {
      lastUserScroll.current = Date.now()
    }
    scroller.addEventListener('wheel', mark, { passive: true })
    scroller.addEventListener('touchstart', mark, { passive: true })
    scroller.addEventListener('touchmove', mark, { passive: true })
    return () => {
      scroller.removeEventListener('wheel', mark)
      scroller.removeEventListener('touchstart', mark)
      scroller.removeEventListener('touchmove', mark)
    }
  }, [])

  const pick = (i: number) => {
    picked.current = true
    onPick(i)
  }

  // 当前句滚到吸顶区下方那段可视范围的中间
  useEffect(() => {
    const el = activeRef.current
    const scroller = el?.closest<HTMLElement>('.scroll')
    const fromPick = picked.current
    picked.current = false
    if (!el || !scroller) return
    // 播放自动推进时尊重用户刚做的滚动，别打断他正在读的地方
    if (!fromPick && Date.now() - lastUserScroll.current < 3000) return

    // 吸顶区（当前句 + 参数条）盖住了滚动容器顶部，可视区从它底边算起。
    // 还没滚到吸顶位置时它就在文档流里的位置，用 rect 底边判断两种情况都对。
    const stage = scroller.querySelector<HTMLElement>('.stage')
    const scrollerTop = scroller.getBoundingClientRect().top
    const stageBottom = stage
      ? Math.max(0, stage.getBoundingClientRect().bottom - scrollerTop)
      : 0

    const viewport = scroller.clientHeight - stageBottom
    const delta = el.getBoundingClientRect().top - scrollerTop
    const target =
      scroller.scrollTop + delta - stageBottom - Math.max(0, (viewport - el.offsetHeight) / 2)
    scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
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
              onClick={() => pick(s.i)}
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
