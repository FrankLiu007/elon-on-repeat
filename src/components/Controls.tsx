import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Mode, TransLang } from '../types'
import { LANG_LABEL } from '../types'
import { useT } from '../i18n'

interface Props {
  rate: number
  onRate: (r: number) => void
  mode: Mode
  onMode: (m: Mode) => void
  loopGap: number
  onLoopGap: (g: number) => void
  showText: boolean
  onToggleText: () => void
  transLang: TransLang | null
  onTransLang: (l: TransLang | null) => void
  transLangs: TransLang[]
  /** 可用的倍速档位 —— 不同音源支持的档位不一样 */
  rates: number[]
}

/** 本地音频：原生 playbackRate，任意档位都行 */
export const LOCAL_RATES = [0.5, 0.65, 0.75, 1, 1.25]

/** YouTube 内嵌：播放器只认这几个档 */
export const YT_RATES = [0.5, 0.75, 1, 1.25, 1.5]

/** 循环间隔档位；0 那一档的文案来自词条（各语言不一样） */
const GAPS = [0, 0.15, 0.4, 1]

/**
 * 播放参数条。
 *
 * 原来四个「标签 + 档位」竖排成四行，手机上纵向吃掉近 200px，
 * 字幕区被压得只剩一两条。现在默认只占一行：
 *   [单句 | 连播]  [1× · 0.15s · 文本 ▾]
 * 右边那颗摘要按钮把倍速 / 间隔 / 显示语言收进浮层 ——
 * 这些是「听几遍才调一次」的参数，不值得常驻屏幕。
 * 模式是最高频的开关，留在外面。
 */
export function Controls({
  rate,
  onRate,
  mode,
  onMode,
  loopGap,
  onLoopGap,
  showText,
  onToggleText,
  transLang,
  onTransLang,
  transLangs,
  rates,
}: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  /** 固定定位的坐标；null 表示还没量出来，先不显示 */
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  /**
   * 量出弹窗该放在哪。
   *
   * 弹窗渲染到 body 上用 fixed 定位 —— 它原先在 `.scroll`（overflow: auto）
   * 里面向上展开，纯音频时上方没有视频区垫着，超出滚动容器的部分直接被裁掉。
   * fixed 元素不受任何祖先 overflow 裁剪，但这个坐标就得自己算：
   * 优先往上开（不挡字幕），上面放不下再翻到下面，横向夹在视口里。
   */
  const place = useCallback(() => {
    const btn = btnRef.current
    const panel = panelRef.current
    if (!btn || !panel) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const gap = 4
    const edge = 6
    const r = btn.getBoundingClientRect()
    const ph = panel.offsetHeight
    const pw = panel.offsetWidth

    // 优先往上开：下面紧接着字幕和播放条，往下开会把它们盖住。
    // 上方确实放不下时才翻到下面；再挤就贴住视口边（弹窗自己能滚，见 CSS max-height）。
    const above = r.top - gap - ph
    const below = r.bottom + gap
    const top =
      above >= edge
        ? above
        : below + ph <= vh - edge
          ? below
          : Math.max(edge, Math.min(above, vh - ph - edge))
    const left = Math.min(Math.max(edge, r.right - pw), vw - pw - edge)
    setPos({ top, left })
  }, [])

  // 打开时先量一次（此时弹窗已挂载但还不可见），之后跟着滚动 / 缩放走
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    place()
    // capture: true —— 播放页的滚动发生在 .scroll 上而不是 window，
    // 冒泡阶段收不到，用捕获阶段才能跟着按钮一起移动
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  // 点别处 / 按 Esc 收起。只在打开时挂监听，平时不占全局事件
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node
      // 弹窗已经不在 boxRef 里了，两边都得判
      if (boxRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // 摘要行：把当前参数压成一行，一眼看得到现在的设置
  const summary = [
    `${rate}×`,
    loopGap === 0 ? t('gapSeamless') : `${loopGap}s`,
    showText ? (transLang ? LANG_LABEL[transLang] : 'EN') : t('blind'),
  ].join(' · ')

  return (
    <div className="controls" ref={boxRef}>
      <div className="segmented" role="group" aria-label={t('mode')}>
        <button
          type="button"
          className={mode === 'single' ? 'on' : ''}
          onClick={() => onMode('single')}
          aria-pressed={mode === 'single'}
          title={t('modeSingle')}
        >
          {t('modeSingleShort')}
        </button>
        <button
          type="button"
          className={mode === 'continuous' ? 'on' : ''}
          onClick={() => onMode('continuous')}
          aria-pressed={mode === 'continuous'}
          title={t('modeContinuous')}
        >
          {t('modeContinuousShort')}
        </button>
      </div>

      <button
        ref={btnRef}
        type="button"
        className={`controls__more${open ? ' controls__more--open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t('playOptions')}
        title={t('playOptions')}
      >
        <span className="controls__summary">{summary}</span>
        <span className="controls__caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="controls__panel"
            style={{ top: pos?.top ?? 0, left: pos?.left ?? 0 }}
            // 量出坐标之前先藏起来，避免闪一下在左上角
            hidden={!pos}
          >
            <div className="controls__row">
              <span className="controls__label">{t('speed')}</span>
              <div className="chips">
                {rates.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={rate === r ? 'chip chip--on' : 'chip'}
                    onClick={() => onRate(r)}
                    aria-pressed={rate === r}
                  >
                    {r}×
                  </button>
                ))}
              </div>
            </div>

            <div className="controls__row">
              <span className="controls__label">{t('loopGap')}</span>
              <div className="chips">
                {GAPS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={loopGap === g ? 'chip chip--on' : 'chip'}
                    onClick={() => onLoopGap(g)}
                    aria-pressed={loopGap === g}
                  >
                    {g === 0 ? t('gapSeamless') : `${g}s`}
                  </button>
                ))}
              </div>
            </div>

            <div className="controls__row">
              <span className="controls__label">{t('display')}</span>
              <div className="chips">
                <button
                  type="button"
                  className={showText ? 'chip chip--on' : 'chip'}
                  onClick={onToggleText}
                  aria-pressed={showText}
                >
                  {showText ? t('textOn') : t('blind')}
                </button>
                {/* 语言按钮上的名字用语言的自称，不翻译 —— 这样任何界面语言下都认得出 */}
                <button
                  type="button"
                  className={transLang === null ? 'chip chip--on' : 'chip'}
                  onClick={() => onTransLang(null)}
                  disabled={!showText || !transLangs.length}
                >
                  EN
                </button>
                {transLangs.map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={transLang === l ? 'chip chip--on' : 'chip'}
                    onClick={() => onTransLang(l)}
                    disabled={!showText}
                    lang={l}
                  >
                    {LANG_LABEL[l]}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
