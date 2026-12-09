import { useT } from '../i18n'

interface Props {
  playing: boolean
  disabled: boolean
  onToggle: () => void
  onPrev: () => void
  onNext: () => void
  onReplay: () => void
  index: number
  total: number
}

export function PlayerBar({
  playing,
  disabled,
  onToggle,
  onPrev,
  onNext,
  onReplay,
  index,
  total,
}: Props) {
  const t = useT()
  return (
    <div className="bar">
      <button
        type="button"
        className="bar__btn"
        onClick={onPrev}
        disabled={disabled || index <= 0}
        aria-label={t('prev')}
        title={t('prev')}
      >
        ◀
      </button>

      <button
        type="button"
        className="bar__btn bar__btn--replay"
        onClick={onReplay}
        disabled={disabled}
        aria-label={t('replay')}
        title={t('replay')}
      >
        ↺
      </button>

      <button
        type="button"
        className="bar__btn bar__btn--main"
        onClick={onToggle}
        disabled={disabled}
        aria-label={playing ? t('pause') : t('play')}
        title={playing ? t('pause') : t('play')}
      >
        {playing ? '❚❚' : '▶'}
      </button>

      <button
        type="button"
        className="bar__btn"
        onClick={onNext}
        disabled={disabled || index >= total - 1}
        aria-label={t('next')}
        title={t('next')}
      >
        ▶
      </button>

      <div className="bar__count">
        {index + 1} / {total}
      </div>
    </div>
  )
}
