import { useCallback, useEffect, useRef, useState } from 'react'
import type { Mode, Track } from '../types'
import { YT_STATE } from '../yt'
import { useYTPlayer } from './useYTPlayer'

interface Options {
  track: Track | null
  initialIndex?: number
  initialRate?: number
  initialMode?: Mode
  initialLoopGap?: number
}
const PRE_ROLL = 0.06 // 句首前留一点点，避免吃掉第一个辅音
const TAIL_GUARD = 0.08 // 提前一点回跳，减少接缝空白

/**
 * YouTube 播放器只认这几个倍速，设置别的值会被它自己掰回最近的档。
 * 所以界面上的倍速要映射到最近的合法档位。
 */
const YT_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

export function toYTRate(rate: number): number {
  let best = YT_RATES[0]
  let bestDiff = Infinity
  for (const r of YT_RATES) {
    const d = Math.abs(r - rate)
    if (d < bestDiff) {
      bestDiff = d
      best = r
    }
  }
  return best
}

/**
 * YouTube 内嵌播放器的句子级循环引擎。
 *
 * 逻辑跟本地 <audio> 版一致，只是「当前时间」来自 YT 的 getCurrentTime，
 * 「seek」来自 seekTo。差别在于：YT 播放器在元数据就绪前不能 seek，
 * 所以 seek 会等到状态变成 CUED/PLAYING 之后再执行。
 */
export function useYTPlayback({
  track,
  initialIndex = 0,
  initialRate = 1,
  initialMode = 'single',
  initialLoopGap = 0.15,
}: Options) {
  const videoId = track?.ytId ?? null
  const { wrapRef, playerRef, ready, error: ytError, state } = useYTPlayer(videoId)

  const [index, setIndex] = useState(initialIndex)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(initialRate)
  const [mode, setMode] = useState<Mode>(initialMode)
  const [loopGap, setLoopGap] = useState(initialLoopGap)
  const [error, setError] = useState<unknown>(null)

  const stateRef = useRef({ index, mode, loopGap, rate, playing })
  stateRef.current = { index, mode, loopGap, rate, playing }

  const trackRef = useRef(track)
  trackRef.current = track

  const gapUntil = useRef(0)
  const rafRef = useRef<number | null>(null)
  /** 等待 seek 的目标位置；YT 还没就绪时先记着，就绪后补上 */
  const pendingSeek = useRef<number | null>(null)

  /** 把当前句的时间戳写成 seek 目标 */
  const seekTarget = useCallback((i: number) => {
    const t = trackRef.current
    const player = playerRef.current
    if (!t || !player) return
    const s = t.sentences[i]
    if (!s) return
    const target = Math.max(0, s.start - PRE_ROLL)
    player.seekTo(target, true)
    player.setPlaybackRate(toYTRate(stateRef.current.rate))
  }, [playerRef])

  /** 播放某一句 */
  const playSentence = useCallback(
    (i: number, opts?: { restart?: boolean }) => {
      const t = trackRef.current
      const player = playerRef.current
      if (!t || !player) return
      const s = t.sentences[i]
      if (!s) return

      const target = Math.max(0, s.start - PRE_ROLL)

      // 播放器还没就绪就先记下来，等 ready 之后补 seek
      if (!ready) {
        pendingSeek.current = target
        setPlaying(true)
        return
      }

      gapUntil.current = 0
      const cur = player.getCurrentTime()
      if (opts?.restart || Math.abs(cur - target) > 0.25) {
        player.seekTo(target, true)
      }
      player.setPlaybackRate(toYTRate(stateRef.current.rate))
      player.playVideo()
      setPlaying(true)
    },
    [playerRef, ready],
  )

  const pause = useCallback(() => {
    playerRef.current?.pauseVideo()
    setPlaying(false)
  }, [playerRef])

  const toggle = useCallback(() => {
    const player = playerRef.current
    if (!player) return
    if (stateRef.current.playing) pause()
    else playSentence(stateRef.current.index)
  }, [pause, playSentence, playerRef])

  const goTo = useCallback(
    (i: number, autoplay = true) => {
      const t = trackRef.current
      if (!t) return
      const clamped = Math.max(0, Math.min(t.sentences.length - 1, i))
      setIndex(clamped)
      if (autoplay) playSentence(clamped, { restart: true })
      else seekTarget(clamped)
    },
    [playSentence, seekTarget],
  )

  const next = useCallback(() => goTo(stateRef.current.index + 1), [goTo])
  const prev = useCallback(() => goTo(stateRef.current.index - 1), [goTo])

  const changeRate = useCallback((r: number) => {
    setRate(r)
    playerRef.current?.setPlaybackRate(toYTRate(r))
  }, [playerRef])

  // ---- 就绪后补上挂起的那次 seek
  useEffect(() => {
    if (!ready) return
    const player = playerRef.current
    if (!player) return
    if (pendingSeek.current !== null) {
      player.seekTo(pendingSeek.current, true)
      pendingSeek.current = null
    }
    player.setPlaybackRate(toYTRate(stateRef.current.rate))
  }, [ready, playerRef])

  // ---- 循环驱动：rAF 判句尾，比 timeupdate 细腻
  useEffect(() => {
    const tick = () => {
      rafRef.current = requestAnimationFrame(tick)
      const t = trackRef.current
      const st = stateRef.current
      const player = playerRef.current
      if (!t || !player) return

      // 等待循环间隙（此时是暂停的，必须在 paused 判断之前处理）
      if (gapUntil.current > 0) {
        if (performance.now() >= gapUntil.current) {
          gapUntil.current = 0
          playSentence(st.index, { restart: true })
        }
        return
      }

      if (player.getPlayerState() !== YT_STATE.PLAYING) return

      const s = t.sentences[st.index]
      if (!s) return

      const now = player.getCurrentTime()
      if (now >= s.end - TAIL_GUARD) {
        if (st.mode === 'single') {
          if (st.loopGap > 0) {
            player.pauseVideo()
            gapUntil.current = performance.now() + st.loopGap * 1000
          } else {
            playSentence(st.index, { restart: true })
          }
        } else {
          if (st.index + 1 < t.sentences.length) {
            setIndex(st.index + 1)
            playSentence(st.index + 1, { restart: true })
          } else {
            player.pauseVideo()
            setPlaying(false)
          }
        }
        return
      }

      // 视频播完了，但当前句还没到句尾。
      // YouTube 上的版本有时比源站短几十秒（剪过），这时回跳重播，
      // 否则循环会卡住不动。
      if (player.getPlayerState() === YT_STATE.ENDED) {
        playSentence(st.index, { restart: true })
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
  }, [playSentence, playerRef])

  // ---- 换素材时重置
  useEffect(() => {
    setIndex(initialIndex)
    setPlaying(false)
    setError(null)
    gapUntil.current = 0
    pendingSeek.current = null
  }, [track, initialIndex])

  // ---- YT 报错时透出
  useEffect(() => {
    if (ytError) setError(ytError)
  }, [ytError])

  return {
    wrapRef,
    index,
    sentence: track?.sentences[index] ?? null,
    playing,
    rate,
    mode,
    loopGap,
    ready,
    error,
    state,
    setMode,
    setLoopGap,
    setIndex,
    goTo,
    next,
    prev,
    toggle,
    pause,
    playSentence,
    changeRate,
  }
}
