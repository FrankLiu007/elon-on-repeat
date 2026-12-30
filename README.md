# Elon on Repeat

[中文](README.cn.md) · **English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Español](README.es.md)

> A focused English listening player built around sentence-level repetition. It splits Elon Musk's public speeches into individual sentences, paired with multilingual subtitles (Chinese / French / German / Russian / Spanish), so you can loop a single sentence indefinitely, play through an entire talk, change speed without changing pitch, or hide the subtitles for blind listening.
>
> Both the material and the player run locally — no account, no backend.

One-line summary: **Split the speech into sentences; by default the player stays on the same sentence and repeats it, so you understand every word before moving on.**

> This project is not affiliated with Elon Musk or any of his companies. Material is drawn from public speeches; subtitles are curated by [Elon Musk Archive](https://elonmuskarchive.org) and are for personal study only. Do not redistribute the audio or subtitles.

> **Playback source:** By default it uses the **YouTube embedded player** (iframe) — no audio is downloaded; the original YouTube video plays right inside the page, and sentence-level timestamps still work. Local `.opus` audio is still available (where a file exists), and takes priority when present.

---

## Why Elon

Elon is my hero — that's the honest reason this player exists.

And learning English, like learning anything, comes down to two steps: **first pick content you genuinely love, then repeat it to the extreme.** Boring material doesn't survive week two, no matter how good the method is; and without repetition nothing sticks. So the content here is chosen by affection first — talks I'd want to understand word by word anyway. The player then does the only thing that actually matters: it makes extreme repetition cheap.

## Why "sentence loop"

The problem with listening to long speeches is that after one pass you remember nothing, and rewinding never lands on the right spot.
So this player splits the audio into sentences and, by default, **stays on the same sentence and repeats it** — you move on manually only after you've caught every word. Subtitles show only the current sentence, so the full page of text can't steal your attention.

## Audio source: local audio / YouTube embedded

The player supports two audio sources, **chosen per material**, and the choice is remembered (survives refresh and restarts). The badge at the top is the toggle button — click it to switch between the two.

| Case | Badge shows | Can switch? | Speed steps |
| --- | --- | --- | --- |
| Local `.opus` + YouTube id | "Local audio" / "YouTube embedded" | Yes, click the badge | Local 0.5 / 0.65 / 0.75 / 1 / 1.25; YouTube 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| YouTube id only | "YouTube embedded" | No | 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| Local `.opus` only | "Local audio" | No | 0.5 / 0.65 / 0.75 / 1 / 1.25 |
| Neither | "No audio source" | No | — subtitles only |

The speed steps differ because **the YouTube player only accepts a fixed set of rates** — `setPlaybackRate(0.65)` gets snapped back to 0.5 or 0.75 by the player itself. Local audio uses the native `playbackRate`, so finer steps like 0.65 are only available locally.

### Choosing between the two sources

- **Local audio** — fully offline, no ads, finer speed steps. Downside: disk space.
- **YouTube embedded** — no disk usage, always the latest quality. Downside: needs network, has ads, fewer speed steps.

### The cost of each

**YouTube embedded:**

- **Must be able to reach `youtube.com`** — if a firewall or extension blocks it, the embedded player won't load (the page shows a hint).
- **Carries YouTube ads** — during ads `getCurrentTime()` stops advancing, so sentence looping waits for the ad to finish.
- **Videos that disallow embedding won't play** — a few entries report code 101/150.

**Local audio:**

- **Must be downloaded first** — see the "Download audio" section below.
- **Disk usage** — about 2.2GB for everything.

**The audio track can be shorter than the source:**

For a few talks, the YouTube video is tens of seconds shorter than the version used for timestamp alignment on the source site (intros trimmed, etc.). In that case the download script records a correction factor (`timeScale`), and **both audio sources scale the timeline by it** — after all, it's the YouTube version that's short, and the local audio is downloaded from that same version. For the vast majority of talks both match (within 0.1%), so no factor is applied.

---

## Download audio

Audio isn't required — by default playback uses the YouTube embed. But once downloaded locally you can listen fully offline, with finer speed steps and no ads.

### One command

```bash
npm run audio
```

It fetches the audio for every material not yet downloaded, transcodes it into the playback format, and stores it at `public/data/<id>.opus`.

### Dependencies

- **`ffmpeg`** — install it yourself and put it on `PATH` (on Windows, `choco install ffmpeg`).
- **`yt-dlp`** — downloaded automatically on first run into `.cache/bin/`; nothing to do.
- **Network** — must be able to reach `youtube.com`.

### Arguments

```bash
npm run audio -- --limit=5          # download only 5 talks, to try it out
npm run audio -- --id=xxx           # download one specific talk
npm run audio -- --concurrency=2    # parallel jobs (default 3)
npm run audio -- --delay=2000       # delay between jobs (ms)
npm run audio -- --force            # re-download even existing ones
npm run audio -- --redo=failed      # only re-run previously failed jobs
```

### Resumable downloads

Progress is written to `.cache/audio-state.json`. If interrupted, just re-run `npm run audio` and it skips what's already downloaded.

### Output format

```
public/data/<id>.opus               # mono 48kHz Opus 24kbps
```

All 245 talks / 219 hours take about **2.2GB** on disk. Downloads use the original audio track (about 9.5GB), kept in `.cache/audio-work/` and **not deleted** — kept around for review and to avoid `EBUSY` when deleting files on Windows. You can delete that whole directory anytime if you don't need it.

After downloading, the script writes back the `audio` / `audioBytes` fields of each `<id>.json` and syncs `index.json`, so the player knows local audio exists and the list page shows sizes.

### No longer want audio?

Just delete `public/data/*.opus`; the app automatically falls back to the YouTube embed.

### YouTube's download limits

YouTube applies bot detection to anonymous downloads; the default client gets rejected:

```
ERROR: Sign in to confirm you're not a bot.
```

The script bypasses this with `--extractor-args "youtube:player_client=tv_embedded"` (the embedded client isn't subject to that limit), and on failure retries in the order `tv_embedded` → `mediaconnect` → default. Transient `SSL: UNEXPECTED_EOF` errors almost always pass within 3 retries.

The downloaded audio track is strictly aligned with the source timestamps — for 239 talks the `sourceUrl` video id matches `ytId` exactly, and the transcoded audio duration differs from the material's `durationSec` by less than 0.1%.

The script also includes two protections for long videos:

- **Watchdog** — if a download stalls on a fragment for more than 90 seconds, it's aborted and retried with a different client.
- **Atomic write** — transcodes to `<id>.<client>.part.opus` first, then renames on success, so the app never reads a half-written file.

> **Audio is for personal study only; do not redistribute.** Subtitle source: [Elon Musk Archive](https://elonmuskarchive.org).

---

### Filling in YouTube video ids

`scripts/fetch-yt-ids.mjs` parses the video id out of the source entry page and writes it into the `ytId` field of `<id>.json` and `index.json`:

```bash
npm run yt-ids                # only fill missing ones
node scripts/fetch-yt-ids.mjs --force    # re-fetch everything
node scripts/fetch-yt-ids.mjs --id=xxx   # handle one specific talk
```

Parsing order: first look for an `<iframe src="...youtube...embed/VIDEO_ID">` on the page (that's the video the source site itself plays, so it's guaranteed to match the timestamps), then fall back to scanning the full text for `watch?v=` / `youtu.be=` links. Results are cached in `.cache/yt-ids.json`.

Of the 251 talks, **245** got a video id. The remaining 6 come from sources that aren't YouTube (Fox News, Fox Business, Apple Podcasts, etc.) — they can neither be embedded nor downloaded, so only subtitles are available:

`hannity-solo-2025-musk`, `kudlow-doge-2025-musk`, `hannity-trump-musk-2025`, `jordan-peterson-2024-musk`, `recode-decode-with-kara-swisher-2018-11-02`, `spacex-2017-company-update`

---

## Features

- **Sentence loop** — when a sentence ends it jumps back; gap can be "seamless / 0.15s / 0.4s / 1s"
- **Continuous play** — after a sentence ends it advances to the next one
- **Compact controls bar** — the player keeps only "sentence loop / play all" plus one button showing the current settings (e.g. `1× · 0.15s · EN`); speed, gap and display language open in a popover. These are "set once, then forget" knobs, so they no longer take permanent screen space and leave several more subtitle lines visible
- **One scroll for the whole page** — the current sentence and controls bar are a sticky header over the transcript, and the video sits above them scrolling away: scrolling is native across that whole area, gestures work anywhere and touch has real momentum. Scroll up whenever you want to see the video, and while you're just listening the transcript gets all the remaining height. The player bar stays docked at the bottom even at sentence 800. Auto-follow won't yank the view while you're reading (it backs off for 3 s after you scroll), but tapping a sentence always jumps there
- **Speed** — 0.5× / 0.65× / 0.75× / 1× / 1.25× (local) / 0.5× / 0.75× / 1× / 1.25× / 1.5× (YouTube), speed change without pitch change
- **Dual audio source** — local audio / YouTube embedded, remembered per talk, switched with one click on the top badge
- **Multilingual comparison** — English original + one translation, switchable anytime; translation off by default, turn on as needed
- **Blind listening mode** — no sentence text shown, only playback controls; good for checking whether you really understood
- **Light / dark theme** — pick "System / Light / Dark" from the `⋯` menu at the top right (or press `T` to cycle); the choice is remembered
- **Click-to-jump** — click any sentence in the subtitle list to play from there
- **Sentence favorites** — tap ☆ on a sentence (or press `F`) to save it; later tap one to jump back to the original talk and keep looping it
- **Pinned talks** — the 📌 on the right of a list row (or in the player header) pins a talk to the top; multiple pins allowed, most recent first, and pinned talks sit in their own block instead of being repeated in the list below
- **Talk search** — a filter box at the top of the list to find a talk by title among 251
- **Progress hint** — each row shows "continue · sentence N" so you know where you left off
- **Progress memory** — reopen and it returns to the sentence, preferences, and audio source you left off at
- **Keyboard** — see shortcuts below

### Supported languages

Subtitle source [Elon Musk Archive](https://elonmuskarchive.org) provides six languages:

| Language | Code | Toggle button |
| --- | --- | --- |
| English (original) | `en` | `EN` |
| Chinese | `zh` | `中文` |
| French | `fr` | `Français` |
| German | `de` | `Deutsch` |
| Russian | `ru` | `Русский` |
| Spanish | `es` | `Español` |

- English is the **original**; the other five are translations provided by the site — switch via the "display" row.
- Translation coverage varies per talk — the switcher lists only the languages **actually present** for that talk; blocks missing a translation are left blank, the rest work as usual.
- Switching translations doesn't affect audio playback; both subtitle sets share the same sentence-level timestamps.

### Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` `→` | Previous / next sentence |
| `R` | Replay current sentence |
| `H` | Toggle blind listening |
| `F` | Favorite / unfavorite current sentence |
| `L` | Cycle translation language (English → Chinese → French → …) |

---

## Quick start

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

`public/data/` already ships with two materials, one of them (SpaceX) with full audio, so once dependencies are installed you can listen immediately.

To download audio in bulk (offline listening, finer speed steps), run:

```bash
npm run audio        # needs ffmpeg, see "Download audio" section
```

Production build:

```bash
npm run build        # output in dist/
npm run preview
```

Requires Node `^20.19.0 || >=22.12.0` (Vite 8's requirement). Build output references assets with relative paths (`base: './'`), so it can be dropped into any static directory and opened directly.

Any YouTube English video can also be turned into study material — see “Any YouTube video → study material” below.
---

## Making new material

Material isn't hand-written; `scripts/build-data.mjs` fetches it from [Elon Musk Archive](https://elonmuskarchive.org):

```bash
npm run data spacex-2026-company-update
npm run data <id-a> <id-b>          # multiple at once
npm run data <id> --no-audio        # subtitles only, no audio download
npm run data <id> --langs=zh,fr     # fetch only these translations
npm run data <id> --force           # also re-download audio (default reuses existing .opus)
```

`<id>` is the segment in the entry URL on Elon Musk Archive, e.g. `https://elonmuskarchive.org/video/spacex-2026-company-update` corresponds to `spacex-2026-company-update`.

### Batch download

To grab many talks at once, use `scripts/fetch-catalog.mjs` (`npm run data:all`):

```bash
npm run data:all                          # interviews + keynotes, subtitles only
npm run data:all -- --type=keynotes       # keynotes only
npm run data:all -- --limit=20            # try 20 first
npm run data:all -- --langs=zh            # Chinese translations only
npm run data:all -- --audio               # download audio too
npm run data:all -- --delay=2000          # delay between jobs (ms)
npm run data:all -- --concurrency=4     # parallel jobs
npm run data:all -- --retry=3           # retry count on failure
npm run data:all -- --redo=failed         # only re-run previously failed jobs
```

- **Resumable:** progress is written to `.cache/catalog-state.json`; re-running skips completed entries and automatically retries failed ones.
- **Concurrent:** the source site advertises "no rate limit"; tune concurrency with `--concurrency=N` (default 3). Each job internally fetches 6 language pages in parallel, so concurrency shouldn't exceed 5; occasional network failures are retried automatically.
- The entry list comes from the site's catalog API (`/agents/index`), not hand-assembled ids — a mistyped id 404s directly.
- Entries without word-level timestamps are skipped (they can't support sentence-level positioning).
- By default only subtitles are generated (about 15-25 MB); audio is added via `--audio` or later. Existing `.opus` files are reused, so re-running translations won't re-download audio.

### What the pipeline does

1. **Fetch subtitles** — on the English page each word is a `<span>`, reassembled into sentences by sentence-ending punctuation; on translation pages each sentence is a `<span>`, taken directly.
2. **Align languages** — translation page URLs are `/{lang}/video/{id}` (`lang` ∈ `zh|fr|de|ru|es`), and their structure is **identical** to the English page: same "play button" blocks, and the sentence count inside each block matches the English split result one-to-one. So alignment is by "block + sentence index within the block".
   - Play buttons are identified by the `select-text` class — `aria-label` is localized (`Play from here` / `从这里播放` / `Lire à partir d'ici` / …), so it's unreliable.
   - Different block counts → the whole language is dropped; differing sentence counts in a few blocks → only those blocks are left blank, the rest proceed.
   - Some entries **have no translation at all**; their translation page returns the English original (structure identical to the English page, "one word per span" inside blocks). The pipeline detects and drops such languages, so English never gets passed off as a translation.
3. **Fallback parsing** — two "non-standard" page types on the source site are handled with graceful degradation rather than errors:
   - **Audio-only entries**: no sentence-level play buttons, body is `<p>` paragraphs. The pipeline splits by paragraph; English and translations both stay at paragraph granularity, consistent enough to align.
   - **Corrupted-body entries**: the body is the same text repeated and scrambled, causing massive alignment mismatch. The word-level timestamps themselves are clean, so when alignment mismatch exceeds 25% the pipeline rebuilds sentences directly from the word stream (timestamps come straight from the word stream, no alignment), and translations are left blank because block structure is broken.
4. **Word-level timestamps** — fetched in pages via `/agents/excerpt`; because page boundaries expand outward by sentence, the same words get returned repeatedly across pages, so deduplication by `(word, start time)` is required.
5. **Alignment** — greedily align English sentence word order against the audio word stream, allowing a few skipped words, to get each sentence's start/end time. Mismatched sentences are filled in by interpolation from neighbors, leaving no gaps.
6. **Download audio** — `yt-dlp` pulls the raw track, `ffmpeg` transcodes to mono 48kHz Opus (24kbps).
7. **Validation** — sentence counts match, times are monotonically non-decreasing, sentences don't overlap, last sentence doesn't exceed audio duration. Problems are warned about but don't abort.
8. **Monotonization** — a few entries have slightly regressing word-level timestamps that make sentences flow backward or overlap. Before writing out, everything is flattened: `start` non-decreasing, `end >= start`, next sentence's `start >=` previous sentence's `end`. Already-generated files can also be cleaned separately with `node scripts/fix-timings.mjs` (no re-fetch).

### External tool dependencies

- `yt-dlp`: auto-downloaded to `.cache/bin/` on first run, reuses existing cache
- `ffmpeg`: install yourself and put on `PATH`; the script won't auto-download it
- Network: must reach `elonmuskarchive.org` and the YouTube / X audio sources

### Generated artifacts

```
public/data/
├── index.json                          # material index, read by the player's list page
├── spacex-2026-company-update.json     # per-sentence multilingual + timestamps
└── spacex-2026-company-update.opus     # transcoded full audio
```

The index is written **incrementally**: each run only updates the entries generated this time; existing entries are preserved.

---

## Any YouTube video → study material

When you find an English video you like, you no longer have to download, split, and translate by hand. Hand the link to this repo’s AI agent skill, or run the same pipeline yourself.

The default translation language is Chinese. The player frontend does not need changes: output is written as the existing `Track` JSON.

### With Claude Code

Open Claude Code in this repo and say, for example:

> Turn https://www.youtube.com/watch?v=VIDEO_ID into English study material, translate it into Chinese, and import it into the player.

The skill lives at [`.claude/skills/yt-learn/SKILL.md`](.claude/skills/yt-learn/SKILL.md). It validates the link, runs the pipeline, imports into the player, and reports the output paths.

### Manual commands

```bash
node scripts/yt-learn.mjs "https://www.youtube.com/watch?v=VIDEO_ID" --lang=zh
node scripts/yt-learn-to-app.mjs --id=yt-VIDEO_ID
```

Or:

```bash
npm run yt-learn -- "https://youtu.be/VIDEO_ID" --lang=zh
npm run yt-learn-to-app -- --id=yt-VIDEO_ID
```

Common flags:

```bash
node scripts/yt-learn.mjs "<url>" --no-audio          # subtitles and study notes only
node scripts/yt-learn.mjs "<url>" --skip-translate    # English sentences first
node scripts/yt-learn.mjs "<url>" --lang=fr           # translate into French, etc.
node scripts/yt-learn.mjs "<url>" --force             # rebuild even if outputs exist
node scripts/yt-learn-to-app.mjs --id=yt-VIDEO_ID --push   # import, then push to Android
```

Outputs land in `study/<videoId>/` (not committed): `audio.opus`, sentence-level English subtitles, translations, `study.md`, and `track.json`. After import the player reads `public/data/yt-<videoId>.json`.

### Dependencies

- **`yt-dlp`** and **`ffmpeg`**: download audio, transcode, fetch subtitles
- **`claude` CLI, already logged in**: translation reuses the local session; no extra API key
- Network access to `youtube.com`

If a step fails, re-run the same command: finished download and sentence-splitting are skipped, and only the missing stage is filled in.

---

## Data format

### `index.json`

The list page only needs metadata, no sentences, so it's very light:

```json
{
  "generatedAt": "2026-12-08T01:24:27.114Z",
  "entries": [
    {
      "id": "spacex-2026-company-update",
      "title": "SpaceX Company Update",
      "date": "2026-08-11",
      "audio": "spacex-2026-company-update.opus",
      "ytId": "kwNyUTH0asI",
      "audioBytes": 5007826,
      "durationSec": 1744,
      "sentenceCount": 162,
      "languages": ["en", "zh", "fr", "de", "ru", "es"],
      "bilingual": true
    }
  ]
}
```

`audio` being `null` means that talk has no local audio file; if `ytId` has a value, the YouTube embed is used.
If both are empty, only subtitles are available.

### `<id>.json`

```json
{
  "id": "spacex-2026-company-update",
  "title": "SpaceX Company Update",
  "date": "2026-08-11",
  "sourceUrl": "https://x.com/SpaceX/status/2087283977866379361",
  "audio": "spacex-2026-company-update.opus",
  "ytId": "kwNyUTH0asI",
  "audioBytes": 5007826,
  "durationSec": 1744,
  "languages": ["en", "zh", "fr", "de", "ru", "es"],
  "bilingual": true,
  "sentenceCount": 162,
  "orphans": 1,
  "generatedAt": "2026-12-08T01:24:27.093Z",
  "sentences": [
    {
      "i": 0,
      "start": 74.68,
      "end": 85.48,
      "en": "In order to understand the nature of the universe ...",
      "tr": {
        "zh": "为了理解宇宙的本质 ...",
        "fr": "Pour comprendre la nature de l'univers ...",
        "de": "Um die Natur des Universums zu verstehen ...",
        "ru": "Чтобы понять природу вселенной ...",
        "es": "Para entender la naturaleza del universo ..."
      },
      "speaker": "Elon Musk"
    }
  ]
}
```

- `start` / `end` are in seconds, kept to two decimals
- `tr` is translations indexed by language; if a translation is missing, that key is absent (the frontend decides whether to display based on whether the key exists)
- `languages` lists the languages this talk actually has; the frontend switcher renders directly from it
- `ytId` is the corresponding YouTube video id; with it the embedded player works without local audio
- `audio` is the local audio filename (`<id>.opus`), `null` means not yet downloaded
- `timeScale` is the timeline correction factor. For a few talks the YouTube video is shorter than the version used for source-site alignment (intro trimmed), so both audio sources' timestamps must be multiplied by it to land on the track. Normally 1 or absent.- `orphans` is the number of words that failed to align during alignment; smaller means better alignment
- `speaker` may be `null`

### Legacy format compatibility

Earlier versions had a single `zh` field per sentence. The frontend now automatically normalizes `sentence.zh` into `sentence.tr.zh`, and infers `languages` from whatever translations actually exist when it's missing, so old material displays correctly without re-running the pipeline.
---

## Material source and forking

The default material source is [Elon Musk Archive](https://elonmuskarchive.org): the three parts in `scripts/build-data.mjs` — `const API`, `parsePage`, and the paginated `/agents/excerpt` timestamp fetch — are written against that site's page structure.

The player side is completely source-agnostic — it only reads `public/data/index.json` plus one `<id>.json` / `<id>.opus` per talk. **So after forking, if you want to switch to someone else's speeches, just produce files of the same shape as described in the "Data format" section and the frontend needs zero changes.** The "Elon" in the name is the current material source, not an architectural limit.

The audio source is swappable too — `scripts/fetch-audio.mjs` currently pulls from YouTube; to use another source, just change the `resolveSource()` and `downloadRaw()` functions.

## Project structure

```
elon-on-repeat/
├── index.html
├── vite.config.ts
├── scripts/
│   ├── build-data.mjs          # material pipeline (single entry)
│   ├── fetch-catalog.mjs       # batch fetch (resumable)
│   ├── fetch-yt-ids.mjs        # fill YouTube video ids (for embedded playback)
│   ├── fetch-audio.mjs         # download audio + transcode (resumable)
│   ├── fix-timings.mjs         # clean up timestamps of existing files only, no re-fetch
│   ├── yt-core.mjs             # shared YouTube download / subtitle parsing
│   ├── yt-learn.mjs            # any video → study material
│   ├── yt-translate.mjs        # Claude CLI batch translation
│   └── yt-learn-to-app.mjs     # import study material into the player
├── public/data/                # generated material (copied into dist as-is)
└── src/
    ├── App.tsx                 # list / player views + persistence
    ├── data.ts                 # material loading (module-level cache) + legacy format normalization
    ├── storage.ts              # localStorage key prefix + legacy key fallback
    ├── types.ts                # Sentence / Track / Library / Lang / Favorite
    ├── favorites.ts            # favorites store: localStorage snapshot + useSyncExternalStore
    ├── pins.ts                 # pinned talks store: ordered id list + useSyncExternalStore
    ├── yt.ts                   # minimal YouTube IFrame API wrapper
    ├── styles.css
    ├── hooks/
    │   ├── usePlayer.ts        # local audio playback core: loop, speed, seek
    │   ├── useYTPlayer.ts      # YouTube player instance mount & lifecycle
    │   └── useYTPlayback.ts    # YouTube loop engine (same interface as usePlayer)
    └── components/
        ├── TrackPicker.tsx     # material list
        ├── PlayerScreen.tsx    # playback view (shared by both sources)
        ├── Controls.tsx        # mode / speed / gap / display / language
        ├── PlayerBar.tsx       # playback bar
        ├── TranscriptList.tsx  # subtitle list (star button per line)
        ├── FavoritesView.tsx   # favorites: grouping / filter / jump back
        ├── SettingsMenu.tsx    # top-right "⋯": theme / interface language
        └── YouTubeMedia.tsx    # YouTube video area
```

### A few key points about the player

- **Uses `requestAnimationFrame` to detect sentence end, not `timeupdate`** — the latter only fires ~4Hz, so sentence endings get dragged out by tens to hundreds of ms and looping feels sluggish.
- **60ms lead-in at the start of each sentence, 80ms early jump at the end** — avoids eating the first consonant and avoids trailing into silence.
- **The loop-driving effect depends on `track`** — the `<audio>` element only renders when material exists; on first mount it doesn't exist yet, and without re-running the effect the ref is never obtained, so looping never starts.
- **Gap-wait goes before the paused check** — on the "play → pause → wait gap → replay" path the audio is paused, so checking `paused` first just returns early.
- **Translation language stays out of playback logic** — multilingual is just another display of the same sentences, unrelated to timestamps, so switching language never interrupts playback.
- **The two playback engines share one interface** — `usePlayer` (local) and `useYTPlayback` (YouTube) expose the same fields; the App picks one by audio source and the upper layers don't care about the difference.
- **`YT.Player` takes over its mount node** — so React renders only a wrapper, and the real iframe is created dynamically by the hook; on unmount it's manually `destroy()`ed and the wrapper cleared, otherwise React and YT fight over the same DOM.
- **Seeks are deferred while the YouTube player isn't ready** — the embedded player can't seek until the iframe is up, so the target time is stored first and applied once ready.
- **YouTube's speed steps are fixed** — `setPlaybackRate(0.65)` gets snapped back to 0.5 or 0.75, so the speed buttons differ between YT and local modes.
- **The index must be carried across when switching audio source** — swapping engines rebuilds the player, and without an explicit `initialIndex` it jumps back to the opening sentence.
- **Use `effectiveSource` to decide, not the stored value** — the stored `source` only updates on re-render, so two quick clicks compute the same target.
- **The timeline must be corrected by `timeScale`** — for a few talks the YouTube video is shorter than the version used for source-site alignment, so both audio tracks are short and timestamps must scale with it. The scaling lives in `trackForSource()` in `data.ts`, without touching the original material.
- **When the track ends but the sentence hasn't** — it must jump back and replay, otherwise the loop stalls (local checks `audio.ended`, YouTube checks `getPlayerState() === ENDED`).

### Local storage

| Key | Contents |
| --- | --- |
| `elon-on-repeat:last-track` | id of the last-played material |
| `elon-on-repeat:last-index:<id>` | which sentence that material reached |
| `elon-on-repeat:source:<id>` | audio source used for that material (`local` / `youtube`) |
| `elon-on-repeat:prefs` | speed, mode, loop gap, display prefs, current translation language |
| `elon-on-repeat:favorites` | saved sentences (a JSON array of text / material / sentence index / timestamp snapshots) |
| `elon-on-repeat:pins` | pinned material ids (array, most recent first) |

All reads/writes go through `src/storage.ts`, with the prefix centralized there — renaming means changing one constant. On read it falls back to the old prefix `elon-loop:` once, so renaming won't lose saved progress; writes only use the new prefix.
---

## Known limitations

- **Embedded playback needs access to youtube.com** — if a firewall or extension blocks it, the player won't load. In that case download local audio (`npm run audio`).
- **YouTube mode only has five speed steps: 0.5 / 0.75 / 1 / 1.25 / 1.5** — the player doesn't accept values like 0.65; they get snapped to the nearest step.
- **Embedded playback carries YouTube ads** — playback time doesn't advance during ads, so sentence looping waits for the ad to finish.
- **A few videos disallow embedding** — those talks report error 101/150.
- **Downloading audio may hit YouTube's bot detection** — the script bypasses it with the embedded client and retries, but if YouTube tightens its policy you may need `--cookies-from-browser`.
- Timestamp precision depends on the word-level timestamps from the original page; a few filler words or mispronunciations fail to match and are interpolated from neighbors, so sentence boundaries can be slightly off.
- The pipeline depends on Elon Musk Archive's page structure; if their DOM changes, `parsePage` parsing breaks and the script errors out rather than emitting half-finished data.
- A few long videos' translation pages have one or two fewer blocks than the English page; those blocks are left blank in the corresponding language.
- Some entries **have no translation** on the source site; the switcher for those shows only `EN`.
- **Local audio is Ogg Opus and needs iOS 18.4+ / macOS 15.4+** — Apple only added Ogg container support in March 2025. Older iPhone/iPad can't decode it; the app detects this at runtime and says so instead of failing silently. Works on all current Android/Chrome/Firefox/Edge.

---

## PWA: install it on your phone

`npm run build` produces a fully installable PWA. Installed, it opens full screen with no browser chrome.

```bash
npm run build     # output in dist/
npm run preview   # verify locally (the Service Worker only registers in production builds)
```

**Serve it over HTTPS.** A Service Worker only registers on `https://` or `localhost`. A LAN IP (`http://192.168.x.x`) won't work and fails silently.

### Installing

- **Android / desktop Chrome, Edge** — an install icon appears in the address bar, or use "Install app" in the "⋯" settings menu.
- **iOS Safari** — Share → "Add to Home Screen". iOS doesn't allow script-triggered installs, so the settings menu can only show an instruction.

### Caching strategy (`src/sw.ts`)

| Content | Strategy | Notes |
| --- | --- | --- |
| Shell (HTML / JS / CSS / icons / manifest) | precache | Manifest injected at build time, ~300KB. Opens offline. |
| Audio `.opus` | cache-first + hand-rolled Range | 5–90MB each, **never precached** (that 2.2GB would blow up the install). Each track you play is stored once, then works offline. |
| JSON metadata | stale-while-revalidate | Instant open, refreshes in the background. Regenerated material keeps its filename, so plain cache-first would pin stale timelines. |
| YouTube requests | untouched | Cross-origin, quota-bound, possibly firewalled — let the browser handle it. |

**Range requests are the critical part.** When iOS Safari plays `<audio>` it always starts with `Range: bytes=0-1` to probe metadata, and refuses to play unless it gets a `206`. And that first request may itself carry a Range, in which case the network returns only a fragment and the cache never gets a full copy — so the rule is "on a Range request, first make sure the cache holds the whole file, then slice from it". `vite-plugin-pwa`'s `generateSW` can't express this, hence `injectManifest` with a hand-written worker.

### Updates

Updates use the `prompt` strategy: a new version downloads and waits instead of taking over immediately — otherwise the page would swap out from under someone mid-sentence-loop and lose their position. A "Update available / Update" toast appears at the bottom; the reload happens only when confirmed.

### Icons

```bash
npm run icons
```

Rasterizes every size from `assets/logo-source.png` (the illustrated logo — portrait, loop arrow, rocket, wordmark). The script only scales, pads and encodes: output PNGs keep a transparent background and the logo's own silhouette, so shape and edge treatment live in CSS (`.picker__brand-mark` uses a radial mask to feather it into the page). Change the framing or padding in that one file; change the shape in the stylesheet.

### Mobile adaptation

- `viewport-fit=cover` plus `env(safe-area-inset-*)` — in standalone mode content stays clear of the notch and home indicator.
- `@media (pointer: coarse)` raises touch targets to 44px (header icons were only 21–34px). Keyed on pointer type rather than a width breakpoint: a landscape iPad is wider than 560px but still fumble-fingered.
- Media Session (`src/hooks/useMediaSession.ts`) — lock screen and headphone controls work, and the lock-screen card shows the current sentence. **Note that the YouTube embed stops as soon as iOS backgrounds the page**; an iframe player isn't controlled by the page's Media Session. Background listening requires local audio.

---

## Notes

Material comes from public speeches, with subtitles provided by Elon Musk Archive. This project is for personal study only; don't redistribute the downloaded audio or subtitles.

Audio is **downloaded locally by the user** and isn't shipped with the repo — `.gitignore` ignores `public/data/*.opus` and `public/data/*.json` by default. After forking, just run `npm run audio` yourself.