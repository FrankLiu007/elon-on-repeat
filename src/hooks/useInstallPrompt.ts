/**
 * 「安装到主屏幕」的 React 绑定。
 *
 * 两套完全不同的机制，必须都处理：
 *
 * Android / 桌面 Chrome —— 标准 `beforeinstallprompt` 事件。
 *   浏览器判断这个站点可安装后触发，我们拦下事件（preventDefault）
 *   就能在合适的时机用 `prompt()` 弹出原生安装对话框。
 *   必须真的调用 prompt()，否则 Chrome 会自己找时机弹一个小条。
 *
 * iOS Safari —— 没有这个事件，也不允许脚本触发安装。
 *   只能引导用户手动操作：「分享 → 添加到主屏幕」。
 *   所以这里返回一个 installMethod，界面据此显示不同的提示文案。
 *
 * 为什么不自动弹：
 *   用户第一次打开就想听演讲，一个安装弹窗只会碍事。
 *   收进设置菜单里，想装的人自己点。
 */

import { useCallback, useEffect, useState } from 'react'
import { isStandalone } from '../platform'

/** 浏览器给的安装事件（TS 里没有这个类型，就地声明用到的部分） */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/**
 * 当前环境怎么安装：
 *   'prompt'  —— 能走浏览器原生安装对话框（Android / 桌面 Chrome、Edge）
 *   'ios'     —— iOS Safari，只能引导手动「添加到主屏幕」
 *   'installed' —— 已经装好了（独立模式运行）
 *   'none'    —— 都没戏（Firefox、部分国产浏览器），界面不显示入口
 */
export type InstallMethod = 'prompt' | 'ios' | 'installed' | 'none'

function detectIos(): boolean {
  const ua = navigator.userAgent
  // iPadOS 13+ 的 UA 伪装成 macOS，靠触点数区分
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
  return /iPhone|iPad|iPod/.test(ua) || iPad
}

export function useInstallPrompt(): {
  method: InstallMethod
  /** 走原生安装对话框；iOS / 不支持时返回 false，由界面显示手动引导 */
  promptInstall: () => Promise<boolean>
} {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      // 拦下来，等用户从设置菜单里主动点
      e.preventDefault()
      setEvent(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setEvent(null)
    }

    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const promptInstall = useCallback(async () => {
    if (!event) return false
    await event.prompt()
    const choice = await event.userChoice
    // 用户拒绝后这个事件就失效了，浏览器下次访问才会再给 —— 清掉免得再点没反应
    setEvent(null)
    return choice.outcome === 'accepted'
  }, [event])

  const method: InstallMethod = installed
    ? 'installed'
    : event
      ? 'prompt'
      : detectIos()
        ? 'ios'
        : 'none'

  return { method, promptInstall }
}
