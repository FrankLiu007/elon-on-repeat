import { useCallback, useEffect, useRef, useState } from 'react'
import type { Mode, Track } from '../types'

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
 * 播放器：按句子为单位的循环播放。
 * 用原生 <audio> + playbackRate，变速不变调。
 */
export function usePlayer({
  track,
  initialIndex = 0,
  initialRate = 1,
  initialMode = 'single',
  initialLoopGap = 0.15,
}: Options) {
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const [index, setIndex] = useState(initialIndex)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(initialRate)
  const [mode, setMode] = useState<Mode>(initialMode)
  const [loopGap, setLoopGap] = useState(initialLoopGap) // 每遍之间的停顿（秒）
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<unknown>(null)

  // 用 ref 保存循环所需的最新值，避免 timeupdate 闭包过期
  const stateRef = useRef({ index, mode, loopGap, rate, playing })
  stateRef.current = { index, mode, loopGap, rate, playing }

  const trackRef = useRef(track)
  trackRef.current = track

  const gapUntil = useRef(0) // 暂停等待的时间点
  const rafRef = useRef<number | null>(null)

  /** 播放某一句 */
  const playSentence = useCallback((i: number, opts?: { restart?: boolean; continueFrom?: number }) => {
    const audio = audioRef.current
    const t = trackRef.current
    if (!audio || !t) return
    const s = t.sentences[i]
    if (!s) return

    let target = Math.max(0, s.start - PRE_ROLL)
    // 连播且音频仍在流畅前进时，不强制回跳：
    // 相邻句在音轨上几乎无缝相接，seek 回 PRE_ROLL 会重播句尾并触发安卓 WebView
    // Ogg Opus 解码器缓冲刷新，导致「首尾重复 / 一顿一顿」。
    const seamless =
      opts?.continueFrom != null &&
      i === opts.continueFrom + 1 &&
      !audio.paused &&
      audio.currentTime >= target - 0.25 &&
      audio.currentTime <= s.start + 0.35
    // 同一句重播时也强制重置，保证循环一致；切换句子时只在需要时才 seek
    if (!seamless && (opts?.restart || Math.abs(audio.currentTime - target) > 0.25)) {
      // 音轨可能比源站短（YouTube 版本被剪过），seek 超出范围会报错
      const dur = Number.isFinite(audio.duration) ? audio.duration : Infinity
      audio.currentTime = Math.min(target, Math.max(0, dur - 0.1))
    }
    gapUntil.current = 0
    audio.playbackRate = stateRef.current.rate
    void audio.play().then(
      () => setPlaying(true),
      (e: unknown) => {
        setError(e)
        setPlaying(false)
      },
    )
  }, [])

  const pause = useCallback(() => {
    audioRef.current?.pause()
    setPlaying(false)
  }, [])

  const toggle = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) playSentence(stateRef.current.index)
    else pause()
  }, [playSentence, pause])

  const goTo = useCallback(
    (i: number, autoplay = true) => {
      const t = trackRef.current
      if (!t) return
      const clamped = Math.max(0, Math.min(t.sentences.length - 1, i))
      setIndex(clamped)
      if (autoplay) playSentence(clamped, { restart: true })
      else {
        const audio = audioRef.current
        const s = t.sentences[clamped]
        if (audio && s) audio.currentTime = Math.max(0, s.start - PRE_ROLL)
      }
    },
    [playSentence],
  )

  const next = useCallback(() => goTo(stateRef.current.index + 1), [goTo])
  const prev = useCallback(() => goTo(stateRef.current.index - 1), [goTo])

  const changeRate = useCallback((r: number) => {
    setRate(r)
    if (audioRef.current) audioRef.current.playbackRate = r
  }, [])

  // ---- 循环驱动：用 rAF 精确判断句尾，比 timeupdate 细腻得多
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick)
      const t = trackRef.current
      const st = stateRef.current
      if (!t) return

      // 等待循环间隙（此时音频是暂停的，必须在 paused 判断之前处理）
      if (gapUntil.current > 0) {
        if (performance.now() >= gapUntil.current) {
          gapUntil.current = 0
          playSentence(st.index, { restart: true })
        }
        return
      }

      if (audio.paused) return

      const s = t.sentences[st.index]
      if (!s) return

      const now = audio.currentTime

      // 到达句尾
      if (now >= s.end - TAIL_GUARD) {
        if (st.mode === 'single') {
          if (st.loopGap > 0) {
            audio.pause()
            gapUntil.current = performance.now() + st.loopGap * 1000
          } else {
            playSentence(st.index, { restart: true })
          }
        } else {
          // 连播
          if (st.index + 1 < t.sentences.length) {
            setIndex(st.index + 1)
            playSentence(st.index + 1, { restart: true, continueFrom: st.index })
          } else {
            audio.pause()
            setPlaying(false)
          }
        }
        return
      }

      // 音频播完了，但当前句还没到句尾。
      // 下下来的音轨可能比源站短几十秒（YouTube 版本被剪过），
      // 这时 seek 到句首重播，而不是让循环卡死。
      if (audio.ended) {
        playSentence(st.index, { restart: true })
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
    // 依赖 track：<audio> 只在有素材时渲染，必须等它挂载后再抓 ref
  }, [playSentence, track])

  // 换素材时重置
  useEffect(() => {
    setIndex(initialIndex)
    setPlaying(false)
    setReady(false)
    setError(null)
    const audio = audioRef.current
    if (audio && track) {
      audio.load()
    }
  }, [track, initialIndex])

  const onLoaded = useCallback(() => {
    // 元数据就绪时把恢复的偏好写进音频元素，避免首句按 1× 播放
    const audio = audioRef.current
    if (audio) audio.playbackRate = stateRef.current.rate
    setReady(true)
  }, [])

  return {
    audioRef,
    index,
    sentence: track?.sentences[index] ?? null,
    playing,
    rate,
    mode,
    loopGap,
    ready,
    error,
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
    onLoaded,
  }
}
