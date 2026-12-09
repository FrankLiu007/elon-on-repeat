/**
 * 播放能力探测。
 *
 * 为什么需要这个：
 *   素材音频是 ffmpeg 转出来的 **Ogg 容器 + Opus 编码**（见 scripts/build-data.mjs
 *   的 transcode()）。这个格式在 Chrome / Firefox / Edge 上一直可用，但 Safari
 *   直到 **iOS 18.4 / macOS 15.4（2025 年 3 月）** 才加上 Ogg 容器支持 ——
 *   更早的 iPhone / iPad 上 `<audio>` 直接报「不支持该格式」，用户只会看到
 *   播放按钮灰着或点了没反应，完全不知道原因。
 *
 * 所以启动时探测一次，不支持就在界面上说清楚「升级系统 / 换浏览器」。
 * 这比让播放器静默失败好得多，尤其是在手机上 —— 用户没有 DevTools 可看。
 *
 * 注意 canPlayType 的返回值语义：
 *   'probably' / 'maybe' / ''（空串 = 不支持），空串以外都算能用。
 *   显式带上 codecs 参数，不带的话浏览器出于保守只会回 'maybe' 或 ''。
 */

let cached: boolean | null = null

/** 这台设备能不能播 Ogg Opus */
export function canPlayOggOpus(): boolean {
  if (cached !== null) return cached
  try {
    const probe = document.createElement('audio')
    cached = probe.canPlayType('audio/ogg; codecs="opus"') !== ''
  } catch {
    // 极老的环境连 canPlayType 都没有
    cached = false
  }
  return cached
}

/**
 * 采集一段能给用户看的设备信息，用在报错文案里。
 * 不追求完整 UA 解析 —— 只要能让「iOS 17 的老机器」和「桌面 Chrome」区分开就够。
 */
export function platformHint(): string {
  const ua = navigator.userAgent
  // iPadOS 的 UA 伪装成 macOS，靠触点数认出来
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1
  if (/iPhone|iPad|iPod/.test(ua) || iPad) {
    const m = /OS (\d+)[._](\d+)/.exec(ua)
    return m ? `iOS/iPadOS ${m[1]}.${m[2]}` : 'iOS/iPadOS'
  }
  if (/Android/.test(ua)) {
    const m = /Android (\d+)/.exec(ua)
    return m ? `Android ${m[1]}` : 'Android'
  }
  if (/Firefox/.test(ua)) return 'Firefox'
  if (/Edg\//.test(ua)) return 'Edge'
  if (/Chrome/.test(ua)) return 'Chrome'
  if (/Safari/.test(ua)) return 'Safari'
  return 'unknown'
}

/** 是否运行在「添加到主屏幕」的独立模式里（用于文案措辞） */
export function isStandalone(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      // iOS Safari 的非标准字段
      (navigator as unknown as { standalone?: boolean }).standalone === true
    )
  } catch {
    return false
  }
}
