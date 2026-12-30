---
name: yt-learn
description: 把一条 YouTube 英语视频做成逐句学习资料，并可导入本仓库的精听播放器。用户给出 YouTube 链接、想下载音频/字幕、整理成句子、翻译成目标语言时使用。
---

# YouTube 英语视频 → 学习资料

用户给出一条 YouTube 链接（或 11 位视频 id），把它做成可反复精听的学习资料。默认译文语言是中文。不要新起后端，不要向用户要 API Key；翻译走本机已登录的 `claude` CLI。

## 何时触发

- 用户贴了 YouTube 链接，并希望做成英语学习材料
- 用户说「下载这个视频的音频和字幕」「整理成句子」「翻译成中文/法语/…」
- 用户要把这条视频导入本仓库播放器

## 步骤

1. 从用户消息提取 URL / 视频 id 和目标语言。未指定语言时用 `zh`。先校验：

```bash
node -e "import { parseVideoId } from './scripts/yt-core.mjs'; const id = parseVideoId(process.argv[1]); if (!id) { console.error('invalid'); process.exit(1) } console.log(id)" "<user-input>"
```

解析失败就停下来，请用户给一条有效的 YouTube 链接。

2. 跑完整管线（下载音频与字幕、切成完整句、Claude 翻译、写出 `study.md`）：

```bash
node scripts/yt-learn.mjs "<url>" --lang=<lang>
```

常用开关：

- `--no-audio`：只要字幕和学习资料
- `--skip-translate`：先出英文句，稍后再译
- `--force`：已有产物也重做
- `--no-sync`：只生成 `study/<videoId>/`，不导入播放器（默认就是这样）
- `--sync`：管线结束后立刻导入播放器

3. 除非用户只要学习资料、明确说不要导入，否则导入播放器：

```bash
node scripts/yt-learn-to-app.mjs --id=yt-<videoId>
```

用户要求推到手机时再加 `--push`。

4. 向用户汇报：

- 产物目录 `study/<videoId>/`
- 句子数、译文语言、有没有本地音频
- `study.md` 路径
- 是否已写入 `public/data/yt-<videoId>.json`

## 失败时怎么说

- **无法解析链接**：请用户给 `watch?v=` / `youtu.be/` / shorts 链接或 11 位 id。
- **HTTP 429 / 字幕限流**：等一两分钟后重跑同一条命令；已下好的音频会跳过。
- **没有英文字幕**：说明该视频没有可用的英文字幕（手工或自动），无法切句。
- **`Sign in to confirm you're not a bot` / 403**：脚本会换 `player_client` 重试；仍失败则检查本机能否打开 youtube.com，以及 `yt-dlp` 是否可用。
- **Claude CLI 未登录或翻译失败**：英文 `sentences.en.json` / `study.md` 会保留。让用户先 `claude` 登录，然后重跑（不要加 `--skip-translate`）补译文。
- **找不到 `yt-dlp` / `ffmpeg`**：提示安装并放进 PATH。

## 不要做的事

- 不要改播放器前端来迁就新素材；导入格式已经是现有 `Track` JSON。
- 不要把 `study/`、`.cache/`、`public/data/` 里的音频字幕提交进 git。
- 不要把下载的音频或字幕再分发出去。
