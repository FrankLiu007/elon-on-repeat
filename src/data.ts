import type { Lang, Library, Track, TrackMeta } from './types'
import { TRANS_LANGS } from './types'
import { I18nError } from './i18n'

const base = import.meta.env.BASE_URL

/** data/ 下的静态素材相对路径 */
export const dataUrl = (file: string) => `${base}data/${file}`

/** demo/ 下的演示素材（随仓库分发的那一场） */
export const demoUrl = (file: string) => `${base}demo/${file}`

/**
 * 拉一份 JSON。
 * 状态码非 2xx，或者服务器返回 HTML（某些静态托管的 SPA 兜底会把
 * 缺失的文件回成 200 + index.html）都算失败，交给上层回落。
 */
function fetchJson<T>(url: string): Promise<T> {
  return fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json() as Promise<T>
  })
}

let libraryPromise: Promise<Library> | null = null

export function loadLibrary(): Promise<Library> {
  if (!libraryPromise) {
    // 本地还没跑过素材管线时 data/index.json 不存在，
    // 回落到仓库自带的 demo 索引 —— fresh clone 也能直接跑起来。
    libraryPromise = fetchJson<Library>(dataUrl('index.json'))
      .catch(() => fetchJson<Library>(demoUrl('index.json')))
      .catch(() => {
        throw new I18nError('errLibrary')
      })
      .then((lib) => {
        lib.entries = (lib.entries ?? []).map(normalizeMeta)
        return lib
      })
  }
  return libraryPromise
}

const trackCache = new Map<string, Promise<Track>>()

/**
 * 每场素材实际来自哪个目录。
 * 本地生成的都在 data/，随仓库分发的那一场在 demo/。
 * 音频路径必须跟着 JSON 走，否则 demo 素材会去 data/ 找音频然后静默 404。
 */
const trackDir = new Map<string, 'data' | 'demo'>()

export function loadTrack(id: string): Promise<Track> {
  let p = trackCache.get(id)
  if (!p) {
    p = fetchJson<Track>(dataUrl(`${id}.json`))
      .then((t) => {
        trackDir.set(id, 'data')
        return t
      })
      .catch(() =>
        fetchJson<Track>(demoUrl(`${id}.json`)).then((t) => {
          trackDir.set(id, 'demo')
          return t
        }),
      )
      .catch(() => {
        throw new I18nError('errTrack', { id })
      })
      .then(normalizeTrack)
    trackCache.set(id, p)
  }
  return p
}

/** 音频地址：跟这场素材的 JSON 同一个目录 */
export function audioUrl(id: string): string {
  const file = `${id}.opus`
  return trackDir.get(id) === 'demo' ? demoUrl(file) : dataUrl(file)
}

/**
 * 归一化素材元信息。
 * 旧素材没有 languages 字段，按有没有译文推断。
 */
export function normalizeMeta(m: TrackMeta): TrackMeta {
  if (m.languages?.length) return m
  return { ...m, languages: m.bilingual ? ['en', 'zh'] : ['en'] }
}

/**
 * 归一化一场素材：
 *   - 旧格式只有 sentence.zh 字段 -> 搬进 sentence.tr.zh
 *   - languages 缺失 -> 按实际存在的译文推断
 */
export function normalizeTrack(t: Track): Track {
  const sentences = (t.sentences ?? []).map((s) => {
    const legacy = (s as unknown as { zh?: string }).zh
    if (!s.tr && typeof legacy === 'string') {
      return { ...s, tr: legacy ? { zh: legacy } : {} }
    }
    return s
  })

  let languages: Lang[]
  if (t.languages?.length) {
    languages = t.languages
  } else {
    const present = new Set<Lang>(['en'])
    for (const s of sentences) {
      for (const l of TRANS_LANGS) {
        if (s.tr?.[l]) present.add(l)
      }
    }
    const found = TRANS_LANGS.filter((l) => present.has(l))
    languages = found.length ? (['en', ...found] as Lang[]) : ['en']
  }

  return {
    ...t,
    languages,
    bilingual: languages.includes('zh'),
    sentences,
  }
}

/**
 * 按音源拿到「这份时间轴」。
 *
 * 少数场次里 YouTube 上的视频比源站对齐时用的版本短（剪掉了片头之类），
 * 两种音源的音轨都短，这时候时间戳要乘上 timeScale 才落得到音轨里。
 *
 * 返回的是新对象，不动原始素材。
 */
export function trackForSource(t: Track, _source: 'local' | 'youtube' | 'none'): Track {
  if (!t.timeScale || t.timeScale === 1) return t
  const k = t.timeScale
  return {
    ...t,
    sentences: t.sentences.map((s) => ({
      ...s,
      start: Number((s.start * k).toFixed(3)),
      end: Number((s.end * k).toFixed(3)),
    })),
  }
}
