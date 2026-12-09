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
  return (
    <div className="controls">
      <div className="controls__row">
        <span className="controls__label">{t('mode')}</span>
        <div className="segmented">
          <button
            type="button"
            className={mode === 'single' ? 'on' : ''}
            onClick={() => onMode('single')}
          >
            {t('modeSingle')}
          </button>
          <button
            type="button"
            className={mode === 'continuous' ? 'on' : ''}
            onClick={() => onMode('continuous')}
          >
            {t('modeContinuous')}
          </button>
        </div>
      </div>

      <div className="controls__row">
        <span className="controls__label">{t('speed')}</span>
        <div className="chips">
          {rates.map((r) => (
            <button
              key={r}
              type="button"
              className={rate === r ? 'chip chip--on' : 'chip'}
              onClick={() => onRate(r)}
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
    </div>
  )
}
