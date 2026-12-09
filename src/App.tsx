import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadLibrary, loadTrack, audioUrl, trackForSource } from './data'
import type {
  AudioSource,
  Favorite,
  Library,
  Lang,
  Mode,
  Sentence,
  SourcePref,
  Track,
  TrackMeta,
  TransLang,
} from './types'
import { TRANS_LANGS } from './types'
import { isFavorite, removeFavorite, toggleFavorite, useFavorites } from './favorites'
import { togglePin, usePins } from './pins'
import { FavoritesView } from './components/FavoritesView'
import { UpdateToast } from './components/UpdateToast'
import { usePlayer } from './hooks/usePlayer'
import { useYTPlayback } from './hooks/useYTPlayback'
import { useMediaSession } from './hooks/useMediaSession'
import { useTheme } from './hooks/useTheme'
import { useUpdateNotice } from './hooks/useUpdateNotice'
import { isThemePref, nextThemePref, type ThemePref } from './theme'
import { canPlayOggOpus } from './platform'
import { LOCAL_RATES, YT_RATES as YT_RATES_UI } from './components/Controls'
import { TrackPicker } from './components/TrackPicker'
import { PlayerScreen } from './components/PlayerScreen'
import { YouTubeMedia } from './components/YouTubeMedia'
import {
  LS_LAST_TRACK,
  LS_PREFS,
  lsIndexKey,
  lsSourceKey,
  readItem,
  writeItem,
} from './storage'
import {
  detectUiLang,
  errorText,
  I18nProvider,
  isUiLang,
  makeT,
  type UiLang,
} from './i18n'

interface Prefs {
  rate: number
  mode: Mode
  loopGap: number
  showText: boolean
  /** 当前显示的译文语言，null = 只看英文 */
  transLang: TransLang | null
  /** 主题偏好：跟系统 / 浅色 / 深色 */
  theme: ThemePref
  /** 界面语言（跟字幕译文无关） */
  uiLang: UiLang
}

const DEFAULT_PREFS: Prefs = {
  rate: 1,
  mode: 'single',
  loopGap: 0.15,
  showText: true,
  transLang: null,
  theme: 'system',
  uiLang: 'zh',
}

function readPrefs(): Prefs {
  try {
    const raw = readItem(LS_PREFS)
    if (!raw) return { ...DEFAULT_PREFS, uiLang: detectUiLang() }
    const parsed = JSON.parse(raw) as Partial<Prefs> & { showZh?: boolean }
    const base = { ...DEFAULT_PREFS, ...parsed }
    // 旧版本只有 showZh 开关，迁移成 transLang
    if (parsed.transLang === undefined && parsed.showZh) base.transLang = 'zh'
    delete (base as { showZh?: boolean }).showZh
    if (base.transLang && !TRANS_LANGS.includes(base.transLang)) base.transLang = null
    if (!isThemePref(base.theme)) base.theme = 'system'
    // 老用户没有 uiLang 字段：按浏览器语言猜一次，之后就跟着 prefs 走
    if (!isUiLang(base.uiLang)) base.uiLang = detectUiLang()
    return base
  } catch {
    return { ...DEFAULT_PREFS, uiLang: detectUiLang() }
  }
}

export default function App() {
  const [library, setLibrary] = useState<Library | null>(null)
  /** 原始异常，渲染时才按当前界面语言翻译 */
  const [loadError, setLoadError] = useState<unknown>(null)
  const [trackId, setTrackId] = useState<string | null>(null)
  const [track, setTrack] = useState<Track | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(readPrefs)

  // 主题：写到 <html data-theme>，跟随系统时实时响应系统切换
  useTheme(prefs.theme)
  const setThemePref = useCallback((theme: ThemePref) => {
    setPrefs((p) => ({ ...p, theme }))
  }, [])
  /** 快捷键 T：在三种偏好之间循环 */
  const cycleTheme = useCallback(() => {
    setPrefs((p) => ({ ...p, theme: nextThemePref(p.theme) }))
  }, [])

  // 界面语言：同时把 <html lang> 跟上（屏幕阅读器和浏览器翻译提示都认这个）
  const t = useMemo(() => makeT(prefs.uiLang), [prefs.uiLang])
  useEffect(() => {
    document.documentElement.lang = prefs.uiLang === 'zh' ? 'zh-CN' : 'en'
  }, [prefs.uiLang])
  const changeUiLang = useCallback((lang: UiLang) => {
    setPrefs((p) => ({ ...p, uiLang: lang }))
  }, [])

  const [initialIndex, setInitialIndex] = useState(0)

  // 收藏夹视图 / 从收藏跳回原句的指令
  const [view, setView] = useState<'main' | 'favorites'>('main')
  /**
   * 一次性跳转指令。故意不在这里清空 —— StrictMode 下 effect 会跑两次，
   * 第一次清掉的话第二次就退回 localStorage 的旧进度，跳转就丢了。
   * 清空放在「离开这场素材」的几个入口里（见 clearJump）。
   */
  const jumpTarget = useRef<{ trackId: string; index: number } | null>(null)
  const clearJump = useCallback(() => {
    jumpTarget.current = null
  }, [])
  const favorites = useFavorites()
  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites])
  // 置顶的素材（id 有序表，最近的在前）
  const pinned = usePins()
  const pinnedSet = useMemo(() => new Set(pinned), [pinned])

  // 素材索引
  useEffect(() => {
    loadLibrary()
      .then((lib) => {
        setLibrary(lib)
        const last = readItem(LS_LAST_TRACK)
        if (last && lib.entries.some((e) => e.id === last)) setTrackId(last)
        else if (lib.entries.length === 1) setTrackId(lib.entries[0].id)
      })
      .catch((e: unknown) => setLoadError(e))
  }, [])

  // 切素材时恢复进度；从收藏夹跳转时优先用指令里的句序
  useEffect(() => {
    if (!trackId) {
      setTrack(null)
      return
    }
    const jump = jumpTarget.current
    const fromJump = jump?.trackId === trackId ? jump.index : null
    const saved = fromJump ?? Number(readItem(lsIndexKey(trackId)) ?? '0')
    loadTrack(trackId)
      .then((t) => {
        // 素材重新生成后句子数可能变少，旧进度 / 收藏跳转都可能越界
        const max = Math.max(0, t.sentences.length - 1)
        const target = Number.isFinite(saved) ? Math.min(Math.max(0, saved), max) : 0
        setInitialIndex(target)
        setTrack(t)
      })
      .catch((e: unknown) => setLoadError(e))
  }, [trackId])

  // 音源：每场素材各自记住上次的选择。
  // 本地音频可用时默认用本地（离线也能听），否则只能用 YouTube 内嵌。
  const source = useMemo<AudioSource>(() => {
    if (!track) return 'none'
    const hasLocal = !!track.audio
    const hasYt = !!track.ytId
    if (hasLocal && hasYt) {
      const saved = readItem(lsSourceKey(track.id))
      return saved === 'youtube' ? 'youtube' : 'local'
    }
    if (hasLocal) return 'local'
    if (hasYt) return 'youtube'
    return 'none'
  }, [track])

  // 能不能在两种音源之间切换：两种都可用才行
  const canSwitchSource = !!track?.audio && !!track?.ytId

  // 用户在本次会话里手动切过的音源，优先于存储里的记忆
  const [sourceOverride, setSourceOverride] = useState<SourcePref | null>(null)
  useEffect(() => {
    setSourceOverride(null)
  }, [trackId])

  const effectiveSource: AudioSource = useMemo(() => {
    if (!track) return 'none'
    if (sourceOverride && track.audio && track.ytId) return sourceOverride
    return source
  }, [track, sourceOverride, source])

  // 两套播放引擎，按音源选一个。它们的接口保持一致。
  // useYTPlayback 始终拿着 track —— 没有音源的素材虽然不能播，
  // 但句子位置和当前句文本还得显示。
  //
  // 关键：时间轴要按 timeScale 校正。少数场次里 YouTube 上的版本
  // 比源站对齐时用的短，两种音源的音轨都短，时间戳都得跟着缩。
  const scaledTrack = useMemo(
    () => (track ? trackForSource(track, effectiveSource) : null),
    [track, effectiveSource],
  )

  const localPlayer = usePlayer({
    track: effectiveSource === 'local' ? scaledTrack : null,
    initialIndex,
    initialRate: prefs.rate,
    initialMode: prefs.mode,
    initialLoopGap: prefs.loopGap,
  })

  const ytPlayer = useYTPlayback({
    track:
      effectiveSource === 'youtube' || effectiveSource === 'none'
        ? scaledTrack
        : null,
    initialIndex,
    initialRate: prefs.rate,
    initialMode: prefs.mode,
    initialLoopGap: prefs.loopGap,
  })

  const player = effectiveSource === 'local' ? localPlayer : ytPlayer

  // 锁屏 / 通知栏 / 耳机线控。必须在这个位置调用 ——
  // 下面有几个提前 return 的分支，hooks 不能放在它们之后。
  const replayCurrent = useCallback(
    () => player.playSentence(player.index, { restart: true }),
    [player.playSentence, player.index],
  )
  useMediaSession({
    track,
    sentence: player.sentence ?? null,
    index: player.index,
    total: track?.sentences.length ?? 0,
    playing: player.playing,
    ready: player.ready,
    onToggle: player.toggle,
    onPrev: player.prev,
    onNext: player.next,
    onReplay: replayCurrent,
  })

  // 「有新版本」提示（Service Worker 由 main.tsx 注册）
  const update = useUpdateNotice()
  const toast = update.available ? (
    <UpdateToast onApply={update.apply} onDismiss={update.dismiss} />
  ) : null

  const switchSource = useCallback(() => {
    if (!track) return
    // 要用 effectiveSource 而不是 source —— source 是从存储读的，
    // 连点两次的话 source 没变，会算出同一个目标。
    const next: SourcePref = effectiveSource === 'youtube' ? 'local' : 'youtube'
    writeItem(lsSourceKey(track.id), next)
    // 切引擎会重建播放器，索引得带过去，否则会跳回开场
    setInitialIndex(player.index)
    setSourceOverride(next)
  }, [track, effectiveSource, player.index])

  // 当前音源支持的倍速档位
  const availableRates = effectiveSource === 'local' ? LOCAL_RATES : YT_RATES_UI

  // 切换音源后，当前倍速可能不在新音源的档位里（YouTube 不接受 0.65），
  // 这时回退到 1×，否则界面上会一个档位都不亮。
  useEffect(() => {
    if (availableRates.includes(player.rate)) return
    player.changeRate(1)
  }, [availableRates, player.rate, player.changeRate])

  // 偏好持久化
  useEffect(() => {
    writeItem(LS_PREFS, JSON.stringify(prefs))
  }, [prefs])

  // 进度持久化
  useEffect(() => {
    if (trackId) writeItem(lsIndexKey(trackId), String(player.index))
  }, [trackId, player.index])

  useEffect(() => {
    if (trackId) writeItem(LS_LAST_TRACK, trackId)
  }, [trackId])

  // 把播放器状态同步进 prefs（单向：播放器是唯一真源）
  useEffect(() => {
    setPrefs((p) =>
      p.rate === player.rate && p.mode === player.mode && p.loopGap === player.loopGap
        ? p
        : { ...p, rate: player.rate, mode: player.mode, loopGap: player.loopGap },
    )
  }, [player.rate, player.mode, player.loopGap])

  // 本场有哪些译文
  const transLangs = useMemo<TransLang[]>(() => {
    if (!track?.languages) return []
    return TRANS_LANGS.filter((l) => track.languages.includes(l))
  }, [track])

  /** 收藏 / 取消收藏某一句 */
  const toggleFav = useCallback(
    (s: Sentence) => {
      if (!track) return
      // 存原始时间戳（不乘 timeScale），收藏只是文本快照
      toggleFavorite(track, s)
    },
    [track],
  )

  /** 进收藏夹：先把素材卸掉，回来时按落盘进度重新挂载 */
  const returnTrackRef = useRef<string | null>(null)
  const openFavorites = useCallback(() => {
    returnTrackRef.current = trackId
    clearJump()
    setTrackId(null)
    setView('favorites')
  }, [trackId, clearJump])

  /** 从收藏夹返回：回到刚才听的那一场（进度照常恢复） */
  const closeFavorites = useCallback(() => {
    setView('main')
    setTrackId(returnTrackRef.current)
    returnTrackRef.current = null
  }, [])

  /** 从收藏跳回原素材的那一句 */
  const openFavorite = useCallback((fav: Favorite) => {
    jumpTarget.current = { trackId: fav.trackId, index: fav.index }
    setView('main')
    setTrackId(fav.trackId)
  }, [])

  // 当前选择的译文语言在这场里不存在时，回退到没有译文
  useEffect(() => {
    if (!prefs.transLang) return
    if (!transLangs.includes(prefs.transLang)) {
      setPrefs((p) => ({ ...p, transLang: null }))
    }
  }, [transLangs, prefs.transLang])

  // 键盘
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 收藏夹视图 / 列表页没有播放语义，别抢按键
      if (view !== 'main' || !trackId) return
      if (e.target instanceof HTMLInputElement) return
      if (e.code === 'Space') {
        e.preventDefault()
        player.toggle()
      } else if (e.code === 'ArrowRight') {
        e.preventDefault()
        player.next()
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault()
        player.prev()
      } else if (e.key === 'r' || e.key === 'R') {
        player.playSentence(player.index, { restart: true })
      } else if (e.key === 'h' || e.key === 'H') {
        setPrefs((p) => ({ ...p, showText: !p.showText }))
      } else if (e.key === 't' || e.key === 'T') {
        cycleTheme()
      } else if (e.key === 'f' || e.key === 'F') {
        // 收藏 / 取消收藏当前句
        const s = track?.sentences[player.index]
        if (s) toggleFav(s)
      } else if (e.key === 'l' || e.key === 'L') {
        // 循环切换译文语言：英文 -> 第一种译文 -> ... -> 英文
        setPrefs((p) => {
          if (!transLangs.length) return p
          if (!p.transLang) return { ...p, transLang: transLangs[0] }
          const i = transLangs.indexOf(p.transLang)
          const next = transLangs[i + 1]
          return { ...p, transLang: next ?? null }
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [player, transLangs, cycleTheme, track, toggleFav, view, trackId])

  if (loadError) {
    return (
      <I18nProvider lang={prefs.uiLang}>
        <div className="error">
          <h2>{t('loadFailed')}</h2>
          <p>{errorText(loadError, t)}</p>
        </div>
        {toast}
      </I18nProvider>
    )
  }

  if (view === 'favorites') {
    return (
      <I18nProvider lang={prefs.uiLang}>
        <FavoritesView
          favorites={favorites}
          theme={prefs.theme}
          onTheme={setThemePref}
          uiLang={prefs.uiLang}
          onChangeUiLang={changeUiLang}
          transLang={prefs.transLang}
          onOpen={openFavorite}
          onRemove={removeFavorite}
          onBack={closeFavorites}
        />
        {toast}
      </I18nProvider>
    )
  }

  if (!trackId || !track) {
    return (
      <I18nProvider lang={prefs.uiLang}>
        <TrackPicker
          entries={library?.entries ?? []}
          onPick={(id) => setTrackId(id)}
          theme={prefs.theme}
          onTheme={setThemePref}
          uiLang={prefs.uiLang}
          onChangeUiLang={changeUiLang}
          favoriteCount={favorites.length}
          onOpenFavorites={openFavorites}
          pinned={pinned}
          onTogglePin={togglePin}
        />
        {toast}
      </I18nProvider>
    )
  }

  // 设备能不能播本地音频（Ogg Opus 要 iOS 18.4+，见 src/platform.ts）。
  // 不支持时界面会说明原因，播放控件也跟着禁用。
  const audioUnsupported = effectiveSource === 'local' && !canPlayOggOpus()

  const sourceLabel =
    effectiveSource === 'local'
      ? t('sourceLocal')
      : effectiveSource === 'youtube'
        ? t('sourceYouTube')
        : t('sourceNone')

  const media =
    effectiveSource === 'local' ? null : (
      <YouTubeMedia
        wrapRef={ytPlayer.wrapRef}
        ytId={track.ytId ?? null}
        ready={ytPlayer.ready}
        error={ytPlayer.error}
      />
    )

  return (
    <I18nProvider lang={prefs.uiLang}>
      {/* 本地音频用原生 <audio>；YouTube 内嵌不需要这个元素 */}
      {effectiveSource === 'local' && (
        <audio
          ref={localPlayer.audioRef}
          src={audioUrl(track.id)}
          preload="auto"
          onLoadedMetadata={localPlayer.onLoaded}
        />
      )}

      <PlayerScreen
        title={track.title}
        source={effectiveSource}
        media={media}
        sourceLabel={sourceLabel}
        canSwitchSource={canSwitchSource}
        onSwitchSource={switchSource}
        theme={prefs.theme}
        onTheme={setThemePref}
        uiLang={prefs.uiLang}
        onChangeUiLang={changeUiLang}
        favoriteCount={favorites.length}
        onOpenFavorites={openFavorites}
        pinned={pinnedSet.has(track.id)}
        onTogglePin={() => togglePin(track.id)}
        sentences={scaledTrack?.sentences ?? track.sentences}
        sentence={player.sentence}
        starred={isFavorite(track.id, player.index)}
        onToggleFavorite={() => {
          const s = track.sentences[player.index]
          if (s) toggleFav(s)
        }}
        favoriteIds={favoriteIds}
        trackId={track.id}
        onToggleFavoriteSentence={(s) => {
          // 列表里的句子可能来自缩放后的时间轴，收藏存原始那份
          const raw = track.sentences[s.i]
          if (raw) toggleFav(raw)
        }}
        index={player.index}
        total={track.sentences.length}
        playing={player.playing}
        ready={player.ready}
        error={player.error}
        rate={player.rate}
        mode={player.mode}
        loopGap={player.loopGap}
        showText={prefs.showText}
        transLang={prefs.transLang}
        transLangs={transLangs}
        rates={availableRates}
        audioUnsupported={audioUnsupported}
        onRate={player.changeRate}
        onMode={player.setMode}
        onLoopGap={player.setLoopGap}
        onToggleText={() => setPrefs((p) => ({ ...p, showText: !p.showText }))}
        onTransLang={(l) => setPrefs((p) => ({ ...p, transLang: l }))}
        onToggle={player.toggle}
        onPrev={player.prev}
        onNext={player.next}
        onReplay={() => player.playSentence(player.index, { restart: true })}
        onPick={(i) => player.goTo(i)}
        onBack={() => {
          clearJump()
          setTrackId(null)
        }}
      />
      {toast}
    </I18nProvider>
  )
}

export type { TrackMeta, Lang }
