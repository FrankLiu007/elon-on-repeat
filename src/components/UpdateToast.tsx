import { useEffect } from 'react'
import { useT } from '../i18n'

interface Props {
  onApply: () => void
  onDismiss: () => void
}

/**
 * 「有新版本」提示条。
 *
 * 贴底浮动 —— 播放页的高度是 100vh 的 flex 流，插一条进去会把播放条和
 * 字幕列表挤变形，所以用 fixed 叠在上面。
 *
 * 必须能关掉：这是个听读 App，用户可能正听到关键一句，
 * 一条关不掉的通知会一直挡在字幕列表底部。
 * 关掉只是这次会话不再提，下次打开页面会重新检查。
 */
export function UpdateToast({ onApply, onDismiss }: Props) {
  const t = useT()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onDismiss])

  return (
    <div className="toast" role="status">
      <div className="toast__text">
        <span className="toast__title">{t('updateAvailable')}</span>
        <span className="toast__hint">{t('updateHint')}</span>
      </div>
      <button
        type="button"
        className="toast__btn"
        onClick={onApply}
        title={t('updateHint')}
      >
        {t('updateApply')}
      </button>
      <button
        type="button"
        className="toast__close"
        onClick={onDismiss}
        aria-label={t('updateLater')}
        title={t('updateLater')}
      >
        ✕
      </button>
    </div>
  )
}
