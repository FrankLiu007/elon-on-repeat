import { useEffect, useRef, useState } from 'react'
import { THEME_GLYPH, type ThemePref } from '../theme'
import { THEME_KEY, UI_LANGS, UI_LANG_LABEL, useT, type UiLang } from '../i18n'
import { useInstallPrompt } from '../hooks/useInstallPrompt'

/** 主题偏好按「跟系统 → 浅色 → 深色」列出来，跟快捷键 T 的轮换顺序一致 */
const THEME_ORDER: ThemePref[] = ['system', 'light', 'dark']

interface Props {
  theme: ThemePref
  onTheme: (pref: ThemePref) => void
  uiLang: UiLang
  onUiLang: (lang: UiLang) => void
}

/**
 * 头部右上角的「⋯」：主题、界面语言、安装到主屏幕。
 *
 * 这些都是「设一次就不动」的偏好，收进浮层里，顶部只留跟当前这场素材
 * 有关的按钮（音源 / 收藏 / 置顶）。
 *
 * iOS 的安装引导也放这里：Safari 不允许脚本触发安装，只能告诉用户
 * 去哪点。这类一次性提示放在头部会长期占位置，收进菜单更合适 ——
 * 想装的人会自己找，不想装的人永远看不到。
 */
export function SettingsMenu({ theme, onTheme, uiLang, onUiLang }: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const install = useInstallPrompt()

  // 点别处 / 按 Esc 关掉。只在打开时挂监听，平时不占全局事件
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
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

  return (
    <div className="head__more" ref={boxRef}>
      <button
        type="button"
        className="head__icon head__more-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t('settings')}
        title={t('settings')}
      >
        ⋯
      </button>

      {open && (
        <div className="menu" role="group" aria-label={t('settings')}>
          <div className="menu__label">{t('theme')}</div>
          {THEME_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              className={`menu__opt${theme === p ? ' menu__opt--on' : ''}`}
              aria-pressed={theme === p}
              onClick={() => {
                onTheme(p)
                setOpen(false)
              }}
            >
              <span className="menu__glyph">{THEME_GLYPH[p]}</span>
              <span className="menu__opt-text">{t(THEME_KEY[p])}</span>
              {theme === p && <span className="menu__check">✓</span>}
            </button>
          ))}

          <div className="menu__label">{t('uiLang')}</div>
          {UI_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              className={`menu__opt${uiLang === l ? ' menu__opt--on' : ''}`}
              aria-pressed={uiLang === l}
              onClick={() => {
                onUiLang(l)
                setOpen(false)
              }}
            >
              {/* 留出图标那一列的宽度，跟上面主题组的文字起点对齐 */}
              <span className="menu__glyph" aria-hidden="true" />
              {/* 语言名用自称，任何界面语言下都认得出 */}
              <span className="menu__opt-text" lang={l === 'zh' ? 'zh-CN' : 'en'}>
                {UI_LANG_LABEL[l]}
              </span>
              {uiLang === l && <span className="menu__check">✓</span>}
            </button>
          ))}

          {/* 安装入口：只在「能装但还没装」时出现 */}
          {(install.method === 'prompt' || install.method === 'ios') && (
            <>
              <div className="menu__label">{t('install')}</div>
              {install.method === 'prompt' ? (
                <button
                  type="button"
                  className="menu__opt"
                  onClick={async () => {
                    setOpen(false)
                    await install.promptInstall()
                  }}
                >
                  <span className="menu__glyph" aria-hidden="true">
                    ⤓
                  </span>
                  <span className="menu__opt-text">{t('installHint')}</span>
                </button>
              ) : (
                // iOS 只能手动装 —— 这里不是按钮（点它没有动作），
                // 用一行说明文字，让用户知道去 Safari 的分享菜单里找
                <div className="menu__note">
                  <span className="menu__glyph" aria-hidden="true">
                    ⤓
                  </span>
                  <span className="menu__opt-text">{t('installIosHint')}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
