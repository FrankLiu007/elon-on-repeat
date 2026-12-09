import type { RefObject } from 'react'
import { useT, errorText } from '../i18n'

interface Props {
  /** useYTPlayer 返回的 wrapper ref，YT 会往里塞 iframe */
  wrapRef: RefObject<HTMLDivElement | null>
  ytId: string | null
  ready: boolean
  /** 原始异常，渲染时才按当前语言翻译 */
  error: unknown
}

/**
 * YouTube 内嵌视频区。
 *
 * YT.Player 会接管挂载节点，所以这里只渲染一个 wrapper，
 * 真正的 iframe 由 hook 动态创建。
 */
export function YouTubeMedia({ wrapRef, ytId, ready, error }: Props) {
  const t = useT()
  const errText = error ? errorText(error, t) : null
  if (!ytId) {
    return (
      <div className="media media--none">
        <p>{t('mediaNone')}</p>
        <p className="media__hint">{t('mediaNoneHint')}</p>
      </div>
    )
  }

  return (
    <div className="media">
      <div className="media__frame" ref={wrapRef} />
      {!ready && !errText && <div className="media__overlay">{t('ytLoading')}</div>}
      {errText && <div className="media__overlay media__overlay--err">{errText}</div>}
    </div>
  )
}
