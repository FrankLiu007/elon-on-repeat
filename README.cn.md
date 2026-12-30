# Elon on Repeat

**中文** · [English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Español](README.es.md)

> 一个专注「逐句精听」的英语学习播放器。把 Elon Musk 的公开演讲切成一句一句，配上多语对照字幕（中 / 法 / 德 / 俄 / 西），可以单句无限循环、整篇连播、变速不变调、盲听遮字。
>
> 素材和播放器都在本地跑，没有账号、没有后端。

一句话版本：**把演讲按句切开，默认停在同一句上反复播，听清每个词再往下走。**

> 本项目与 Elon Musk 及其任何公司无关联。素材取自公开演讲，字幕由 [Elon Musk Archive](https://elonmuskarchive.org) 整理，仅用于个人学习，请勿再分发音频或字幕。

> **播放源**：默认用 **YouTube 内嵌播放器**（iframe）—— 不下载音频，直接在页面里播 YouTube 上的原视频，逐句时间戳照常生效。本地 `.opus` 音频仍然可用（有一场就有一场），有本地音频时优先用本地。

### 版权与下架

仓库里**只保留一场演示素材**（`public/demo/`）：SpaceX 2026 年公司更新的音频取自 SpaceX 在 [X 上的官方发布](https://x.com/SpaceX/status/2087283977866379361)，字幕由 Elon Musk Archive 整理，仅用于演示播放器效果、让 clone 下来的人开箱能听。

其余素材全部不随仓库分发 —— `public/data/` 在 `.gitignore` 里被整体忽略，由使用者自己跑 `npm run data` / `npm run audio` 在本地生成。这部分音频和字幕的版权属于各自的原始发布方（CBS、NBCUniversal、Bloomberg、BBC、Lex Fridman、Joe Rogan 等）与 Elon Musk Archive，本项目不主张任何权利。

权利人如认为本仓库内容不当，请直接在 [GitHub 开 issue](https://github.com/FrankLiu007/elon-on-repeat/issues) 联系，我会在核实后 24 小时内移除相关文件。


---

## 为什么是 Elon

Elon 是我的英雄 —— 这个播放器存在的理由就这么简单。

而学英语，和学任何东西一样，说到底就两步：**先选你真正热爱的内容，然后极致地重复。** 材料无聊，再好的方法也活不过第二周；从不重复，什么也留不下来。所以这里的素材是「喜欢」优先 —— 这些演讲本来就想一个词一个词听懂。播放器只负责一件事：让极致重复变得不费力气。

## 为什么是「单句循环」

听长演讲最大的问题是：一遍听完什么也没记住，倒回去又找不到刚才那句。

所以这个播放器把音频按句切开，默认停在**同一句上反复播**，听清每个词再手动往下走。字幕只显示当前句，避免整页文本分散注意力。

## 音源：本地音频 / YouTube 内嵌

播放器有两种音源，**每场素材可以自己选**，选完会被记住（刷新、重开都还在）。顶部那个徽标就是切换按钮 —— 点一下在两种音源之间来回切。

| 情况 | 徽标显示 | 能切吗 | 倍速档位 |
| --- | --- | --- | --- |
| 有本地 `.opus` + 有 YouTube id | 「本地音频」/「YouTube 内嵌」 | 能，点徽标切换 | 本地 0.5 / 0.65 / 0.75 / 1 / 1.25；YouTube 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| 只有 YouTube id | 「YouTube 内嵌」 | 不能 | 0.5 / 0.75 / 1 / 1.25 / 1.5 |
| 只有本地 `.opus` | 「本地音频」 | 不能 | 0.5 / 0.65 / 0.75 / 1 / 1.25 |
| 两者都没有 | 「无音源」 | 不能 | —— 只能看字幕 |

倍速档位不一样是因为 **YouTube 播放器只认固定的几档**，`setPlaybackRate(0.65)` 会被它自己掰回 0.5 或 0.75。本地音频用的是原生 `playbackRate`，想要 0.65 这种细档就得走本地。

### 两种音源怎么选

- **本地音频** —— 完全离线可用，没有广告，倍速档位更细。缺点是占磁盘。
- **YouTube 内嵌** —— 不占磁盘，永远是最新画质。缺点是要联网、有广告、倍速档位少。

### 各自的代价

**YouTube 内嵌：**

- **必须能访问 `youtube.com`** —— 被防火墙或扩展拦掉时内嵌播放器加载不出来（页面会给出提示）。
- **会带 YouTube 的广告** —— 广告期间 `getCurrentTime()` 不推进，句子循环会等广告播完再继续。
- **不允许嵌入的视频播不了** —— 少数条目会报 code 101/150。

**本地音频：**

- **要预先下载** —— 见下面「下载音频」一节。
- **磁盘占用** —— 全部下下来约 2.2GB。

**音轨可能比源站短：**

少数场次里，YouTube 上的视频比源站对齐时间戳时用的版本要短几十秒（剪掉了片头之类）。这种情况下载脚本会记下一个校正系数（`timeScale`），**两种音源都按它缩放时间轴** —— 毕竟短的是 YouTube 上的那个版本，本地音频下下来的也是同一份。绝大多数场次两者一致（误差 0.1% 以内），不会有这个系数。

---

## 下载音频

音频不是必需的 —— 默认用 YouTube 内嵌播。但下到本地之后可以完全离线听，而且倍速档位更细、没广告。

### 一条命令

```bash
npm run audio
```

它会把所有还没下过的素材音频抓下来，转成播放用的格式，存到 `public/data/<id>.opus`。

### 依赖

- **`ffmpeg`** —— 需要自己装好并放进 `PATH`（Windows 上 `choco install ffmpeg` 即可）。
- **`yt-dlp`** —— 首次运行会自动下载到 `.cache/bin/`，不用管。
- **网络** —— 要能访问 `youtube.com`。

### 参数

```bash
npm run audio -- --limit=5          # 只下 5 场，先试试
npm run audio -- --id=xxx           # 只下某一场
npm run audio -- --concurrency=2    # 并发条数（默认 3）
npm run audio -- --delay=2000       # 每条之间的间隔（毫秒）
npm run audio -- --force            # 已有的也重新下
npm run audio -- --redo=failed      # 只重跑之前失败的
```

### 断点续传

进度写在 `.cache/audio-state.json`。中断了直接重跑 `npm run audio`，会自动跳过已经下好的。

### 产物格式

```
public/data/<id>.opus               # 单声道 48kHz Opus 24kbps
```

全量 245 场 / 219 小时，落盘约 **2.2GB**。下载用的是原始音轨（约 9.5GB），放在 `.cache/audio-work/` 里**不删** —— 留着方便复查，也省得在 Windows 上删文件时撞 `EBUSY`。不需要的话随时可以手动删掉整个目录。

下载完之后脚本会自动回写 `<id>.json` 的 `audio` / `audioBytes` 字段并同步 `index.json`，播放器据此知道本地音频存在，列表页也会显示体积。

### 不想要音频了怎么办

直接删掉 `public/data/*.opus` 即可，App 会自动退回 YouTube 内嵌播放。

### 关于 YouTube 的下载限制

YouTube 对匿名下载有机器人检测，默认客户端会被拒：

```
ERROR: Sign in to confirm you're not a bot.
```

脚本用 `--extractor-args "youtube:player_client=tv_embedded"` 绕过（嵌入式客户端不受该限制），失败时按 `tv_embedded` → `mediaconnect` → 默认 的顺序降级重试。网络抖动导致的 `SSL: UNEXPECTED_EOF` 重试 3 次内基本都能过。

下载的音轨跟源站时间戳是严格对齐的 —— 239 场素材的 `sourceUrl` 视频 id 与 `ytId` 完全一致，转码后音频时长与素材的 `durationSec` 误差在 0.1% 以内。

脚本还带了两个针对长视频的保护：

- **看门狗** —— 下载卡在某个分片上不动超过 90 秒，就中断掉换客户端重试。
- **原子落盘** —— 先转码到 `<id>.<client>.part.opus`，成功后再改名，避免 App 读到写了一半的文件。

> **音频仅供个人学习使用，请不要再分发。** 字幕来源见 [Elon Musk Archive](https://elonmuskarchive.org)。

---

### 补 YouTube 视频 id

`scripts/fetch-yt-ids.mjs` 从源站条目页里解析视频 id，写进 `<id>.json` 的 `ytId` 字段和 `index.json`：

```bash
npm run yt-ids                # 只补缺失的
node scripts/fetch-yt-ids.mjs --force    # 全部重抓
node scripts/fetch-yt-ids.mjs --id=xxx   # 只处理某一场
```

解析顺序：先找页面里 `<iframe src="...youtube...embed/VIDEO_ID">` 的那个（那才是源站自己拿来播的视频，跟时间戳肯定对得上），再扫全文里的 `watch?v=` / `youtu.be=` 链接兜底。结果缓存在 `.cache/yt-ids.json`。

当前 251 场里有 **245 场**拿到了视频 id。剩下 6 场源站本身不是 YouTube 来源（Fox News、Fox Business、Apple Podcasts 等），既不能内嵌也下不了音频，只能看字幕：

`hannity-solo-2025-musk`、`kudlow-doge-2025-musk`、`hannity-trump-musk-2025`、`jordan-peterson-2024-musk`、`recode-decode-with-kara-swisher-2018-11-02`、`spacex-2017-company-update`

---

## 功能

- **单句循环** —— 一句播完自动回跳，间隔可选「无缝 / 0.15s / 0.4s / 1s」
- **整篇连播** —— 播完一句自动进下一句
- **紧凑参数条** —— 播放页只留「单句 / 连播」和一颗显示当前设置的按钮（形如 `1× · 0.15s · EN`），点开才展开倍速 / 间隔 / 显示语言。这些参数是「听几遍才调一次」的，不占常驻屏幕，一屏能给字幕多留出好几行
- **整页一个滚动** —— 当前句和参数条是字幕列表的吸顶头部，视频排在最前面跟着滚走：滚动由整块区域原生完成，手势落在哪都能滑、触屏有惯性；想看画面往上滑一下就有，精听时字幕能占满剩下的高度。播放条常驻底部，滚到第 800 句也还在手边。播放自动推进时不会打断你正在读的位置（3 秒内自己滚过就不抢视口），但点某一句总会跳过去
- **变速** —— 0.5× / 0.65× / 0.75× / 1× / 1.25×（本地）/ 0.5× / 0.75× / 1× / 1.25× / 1.5×（YouTube），变速不变调
- **双音源** —— 本地音频 / YouTube 内嵌，每场单独记选择，顶部徽标一点就切
- **多语对照** —— 英文原文 + 一种译文，随时切换；译文默认关闭，按需打开
- **盲听模式** —— 一句话都不显示，只留播放控制；适合检验自己是否真的听懂了
- **浅色 / 深色主题** —— 右上角 `⋯` 里选「跟随系统 / 浅色 / 深色」（也能按 `T` 轮换），选择会记住
- **点句跳转** —— 点字幕列表任意一句立刻从那里播
- **句子收藏** —— 好句子点右侧 ☆（或按 `F`）收进收藏夹，之后点一句就能跳回原素材继续单句循环
- **素材置顶** —— 列表行右侧的 📌（或播放页头部的 📌）可以把素材钉到列表最上面，支持多个，最近钉的在最前；置顶的素材单独一块，在列表里不再重复出现
- **素材搜索** —— 列表顶部一个过滤框，251 场里按标题找
- **进度提示** —— 每条素材下方显示「接着听 · 第 N 句」，从上次停下的地方继续
- **进度记忆** —— 关掉再打开，自动回到上次听的那一句、那套偏好、那个音源
- **键盘操作** —— 见下方快捷键

### 支持的语言

字幕源站 [Elon Musk Archive](https://elonmuskarchive.org) 提供六种语言：

| 语言 | 代码 | 切换按钮 |
| --- | --- | --- |
| 英语（原文） | `en` | `EN` |
| 中文 | `zh` | `中文` |
| 法语 | `fr` | `Français` |
| 德语 | `de` | `Deutsch` |
| 俄语 | `ru` | `Русский` |
| 西班牙语 | `es` | `Español` |

- 英文是**原文**，其余五种是站上提供的译文，切到「显示」那一排即可换语言。
- 每场素材的译文覆盖可能不同 —— 切换条只列出这场**实际有**的语言；某个译文缺失的块会留空，其余照常。
- 切换译文不影响音频播放，两种字幕共享同一套句级时间戳。

> 注意区分两件事：上面这套是**字幕译文**（来自素材 JSON，逐句切换）。
> **界面本身**的语言（按钮、提示、报错文案）是另一套偏好，见下方「界面语言」。

### 界面语言（i18n）

界面文案支持中文 / 英文，跟字幕译文互不影响：

- 顶栏右上角 `⋯` 里的「界面语言」选中文 / English，选择存在 `prefs.uiLang` 里，下次打开还在。
- 首次访问没有这个字段时，按浏览器语言猜一次：`zh-*` 用中文，其余一律英文。
- 切换时同步更新 `<html lang>`，`index.html` 里的首屏脚本也会在 React 挂载前先定好，避免屏幕阅读器读到错的语种。
- **加一种界面语言**：在 `src/i18n.tsx` 里照 `EN` 抄一份翻译表，加进 `DICT` 和 `UI_LANGS` 即可。
  中文表是键的基准 —— 少写一个键会直接编译报错，不会静默漏翻。
- 字幕语言按钮上的名字（`中文` `Français` …）**故意不翻译**，用各自语言的自称，任何界面语言下都认得出。

### 快捷键

| 键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` `→` | 上一句 / 下一句 |
| `R` | 重听当前句 |
| `H` | 切换盲听 |
| `F` | 收藏 / 取消收藏当前句 |
| `L` | 轮换译文语言（英文 → 中文 → 法语 → …） |
| `T` | 轮换主题（跟随系统 → 浅色 → 深色） |

---

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:5180
```

`public/demo/` 里带了一场演示素材（SpaceX 2026 公司更新，含完整音频），装完依赖就能直接听。其余素材需要自己在本地生成到 `public/data/`：

```bash
npm run data <id>    # 生成一场的字幕
npm run audio        # 把音频全下下来
```

`public/data/` 不存在或为空时会自动回落到 `public/demo/`，所以 clone 下来不跑任何脚本也能打开。

任意 YouTube 英语视频也可以做成学习资料，见下面「任意 YouTube 视频 → 学习资料」。

想批量把音频下到本地（离线听、细档倍速），跑：

```bash
npm run audio        # 需要 ffmpeg，详见「下载音频」一节
```

生产构建：

```bash
npm run build        # 产物在 dist/
npm run preview
```

需要 Node `^20.19.0 || >=22.12.0`（Vite 8 的要求）。构建产物用相对路径引用资源（`base: './'`），可以直接丢到任意静态目录下打开。

---

## 制作新素材

素材不是手写的，由 `scripts/build-data.mjs` 从 [Elon Musk Archive](https://elonmuskarchive.org) 抓取生成：

```bash
npm run data spacex-2026-company-update
npm run data <id-a> <id-b>          # 可以一次多个
npm run data <id> --no-audio        # 只生成字幕，不下载音频
npm run data <id> --langs=zh,fr     # 只抓这两种译文
npm run data <id> --force           # 音频也重新下载（默认复用已有的 .opus）
```

`<id>` 是 Elon Musk Archive 上条目 URL 里的那段，例如 `https://elonmuskarchive.org/video/spacex-2026-company-update` 对应 `spacex-2026-company-update`。

### 批量下载

想一次抓很多场，用 `scripts/fetch-catalog.mjs`（`npm run data:all`）：

```bash
npm run data:all                          # 访谈 + 主题演讲，只抓字幕
npm run data:all -- --type=keynotes       # 只抓主题演讲
npm run data:all -- --limit=20            # 先跑 20 条试试
npm run data:all -- --langs=zh            # 只抓中文译文
npm run data:all -- --audio               # 连音频一起下载
npm run data:all -- --delay=2000          # 每条之间的间隔（毫秒）
npm run data:all -- --concurrency=4     # 并发条数
npm run data:all -- --retry=3           # 失败重试次数
npm run data:all -- --redo=failed         # 只重跑之前失败过的
```

- **可断点续传**：进度写在 `.cache/catalog-state.json`，中断后重跑会自动跳过已完成的条目，失败的条目下轮自动重试。
- **可并发**：源站标注「无速率限制」，用 `--concurrency=N` 调并发（默认 3）。每条内部还会并发抓 6 个语言页，所以并发数不宜超过 5；网络层偶发失败会自动重试。
- 条目清单来自站点的目录 API（`/agents/index`），不手拼 id —— id 拼错会直接 404。
- 没有词级时间戳的条目会被跳过（那种条目做不了单句定位）。
- 默认只生成字幕（约 15-25 MB），音频按 `--audio` 或之后单独补。已存在的 `.opus` 会被直接复用，重跑译文不会重复下载。

### 管线做了什么

1. **抓字幕** —— 英文页每个词是一个 `<span>`，按句末标点重新拼回句子；译文页每句一个 `<span>`，直接取。
2. **对齐多语** —— 译文页 URL 是 `/{lang}/video/{id}`（`lang` ∈ `zh|fr|de|ru|es`），页面结构与英文页**完全一致**：同样按「播放按钮」分块，块内句数与英文切句结果一一对应。所以按「块 + 块内句序」就能把译文对到英文句上。
   - 播放按钮用 class 里的 `select-text` 识别 —— `aria-label` 是本地化的（`Play from here` / `从这里播放` / `Lire à partir d'ici` / …），靠它不稳。
   - 块数不同 → 整个语言丢弃；个别块句数不同 → 只让那几个块留空，其余照常。
   - 有些条目**根本没翻译**，译文页返回的是英文原文（结构跟英文页一模一样，块内是「一词一 span」）。管线会识别并丢弃这种语言，避免把英文当成译文塞给用户。
3. **兜底解析** —— 源站上有两类「非标准」页面，管线都会降级处理而不是报错：
   - **纯音频条目**：没有逐句播放按钮，正文是 `<p>` 段落。管线按段落切，英文和译文都保持整段，粒度一致即可对齐。
   - **正文损坏条目**：正文是同一段文字重复叠加的乱序文本，导致对齐大面积失配。这类条目的词级时间戳本身是干净的，所以对齐失配超过 25% 时，管线直接用词流重建句子（时间戳直接来自词流，不再对齐），译文因块结构失效而留空。
4. **取词级时间戳** —— 分页请求 `/agents/excerpt`，因为分页边界会按句子外扩、导致同一批词被重复返回，所以要按 `(词, 起始时间)` 去重。
5. **对齐** —— 把英文句子的词序和音频词流做「允许跳过若干词」的贪心对齐，得到每句的起止时间。失配的句子用前后邻居插值补齐，不留空洞。
6. **下载音频** —— `yt-dlp` 拉原始音轨，`ffmpeg` 转成单声道 48kHz Opus（24kbps）。
7. **校验** —— 句数一致、时间单调不倒流、句子间不重叠、末句不超出音频时长。有问题会打警告但不中断。
8. **单调化** —— 少数条目的词级时间戳有小幅回退，会让句子倒流或重叠。落盘前统一抹平：保证 `start` 单调不减、`end >= start`、后一句的 `start >=` 前一句的 `end`。批量跑完还可以用 `node scripts/fix-timings.mjs` 单独清洗已有文件（不重新抓取）。

### 依赖的外部工具

- `yt-dlp`：首次运行自动下载到 `.cache/bin/`，会优先复用已有的缓存
- `ffmpeg`：需要自己装好并放进 `PATH`，脚本不会自动下载
- 网络：能访问 `elonmuskarchive.org` 和 YouTube / X 的音源

### 生成的产物

```
public/data/
├── index.json                          # 素材索引，播放器的列表页读它
├── spacex-2026-company-update.json     # 逐句多语 + 时间戳
└── spacex-2026-company-update.opus     # 转码后的整段音频
```

索引是**合并式**写入的：每次只更新本次生成的条目，已有的其它条目保留。

---

## 任意 YouTube 视频 → 学习资料

看到一条喜欢的英语视频时，不必再手搓下载、切句、翻译。把链接交给本仓库的 AI agent skill，或自己跑同一套管线即可。

默认译文是中文。播放器前端不用改：产物会写成现有的 `Track` JSON。

### 用 Claude Code

在本仓库打开 Claude Code，直接说，例如：

> 把 https://www.youtube.com/watch?v=VIDEO_ID 做成英语学习资料，翻译成中文，并导入播放器。

Skill 在 [`.claude/skills/yt-learn/SKILL.md`](.claude/skills/yt-learn/SKILL.md)。它会校验链接、跑管线、导入播放器，并汇报产物路径。

### 手动命令

```bash
node scripts/yt-learn.mjs "https://www.youtube.com/watch?v=VIDEO_ID" --lang=zh
node scripts/yt-learn-to-app.mjs --id=yt-VIDEO_ID
```

也可以：

```bash
npm run yt-learn -- "https://youtu.be/VIDEO_ID" --lang=zh
npm run yt-learn-to-app -- --id=yt-VIDEO_ID
```

常用参数：

```bash
node scripts/yt-learn.mjs "<url>" --no-audio          # 只要字幕和学习资料
node scripts/yt-learn.mjs "<url>" --skip-translate    # 先出英文句
node scripts/yt-learn.mjs "<url>" --lang=fr           # 译成法语等
node scripts/yt-learn.mjs "<url>" --force             # 已有产物也重做
node scripts/yt-learn-to-app.mjs --id=yt-VIDEO_ID --push   # 导入后推到 Android
```

产物在 `study/<videoId>/`（不入库）：`audio.opus`、按句英文字幕、译文、`study.md`、`track.json`。导入后播放器读 `public/data/yt-<videoId>.json`。

### 依赖

- **`yt-dlp`**、**`ffmpeg`**：下载音频、转码、抓字幕
- **`claude` CLI 已登录**：翻译复用本机登录态，不需要另配 API Key
- 能访问 `youtube.com`

某一步失败时可以重跑：已完成的下载和切句会跳过，只补缺失阶段。

---

## 数据格式

### `index.json`

列表页只需要这些元信息，不含句子，所以很轻：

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

`audio` 为 `null` 时表示这场没有本地音频文件，`ytId` 有值就用 YouTube 内嵌播。
两个都空就只能看字幕。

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

- `start` / `end` 单位是秒，已保留两位小数
- `tr` 是按语言索引的译文；某个译文缺失时该键不存在（前端按「有没有这个键」决定是否显示）
- `languages` 列出这场实际拥有的语言，前端的切换条直接照它渲染
- `ytId` 是对应的 YouTube 视频 id；有它就能用内嵌播放器播，不需要本地音频
- `audio` 是本地音频文件名（`<id>.opus`），`null` 表示还没下
- `timeScale` 是时间轴校正系数。少数场次里 YouTube 上的视频比源站对齐时用的版本短（剪掉了片头），两种音源的时间戳都要乘上它才落得到音轨里。正常是 1 或不存在。- `orphans` 是对齐过程中失配的词数，越小说明对齐越准
- `speaker` 可能为 `null`

### 旧格式兼容

早期版本每句只有一个 `zh` 字段。现在前端会自动把 `sentence.zh` 归一化进 `sentence.tr.zh`，`languages` 缺失时按实际存在的译文推断，所以旧素材不重跑也能正常显示。

---

## 素材源与 fork

默认素材源是 [Elon Musk Archive](https://elonmuskarchive.org)：`scripts/build-data.mjs` 里 `const API`、`parsePage`、以及 `/agents/excerpt` 分页取时间戳这三块是冲着那个站点的页面结构写的。

播放器端对素材源完全无感知 —— 它只认 `public/data/index.json` 加上每场一个 `<id>.json` / `<id>.opus`。**所以你 fork 之后想换成别人的演讲，只要照 `数据格式` 一节产出同样形状的文件，前端一行都不用改。** 名字里的「Elon」是当前素材源，不是架构限制。

音频的来源也是可替换的 —— `scripts/fetch-audio.mjs` 目前从 YouTube 抓，换成别的来源只要改 `resolveSource()` 和 `downloadRaw()` 两个函数。

## 项目结构

```
elon-on-repeat/
├── index.html
├── vite.config.ts
├── scripts/
│   ├── build-data.mjs          # 素材生产管线（单条）
│   ├── fetch-catalog.mjs       # 批量抓取（可断点续传）
│   ├── fetch-yt-ids.mjs        # 补 YouTube 视频 id（内嵌播放用）
│   ├── fetch-audio.mjs         # 下载音频 + 转码（可断点续传）
│   ├── fix-timings.mjs         # 只清洗已有文件的时间戳，不重新抓
│   ├── yt-core.mjs             # YouTube 下载 / 字幕解析公共核心
│   ├── yt-learn.mjs            # 任意视频 → 学习资料
│   ├── yt-translate.mjs        # Claude CLI 批量翻译
│   └── yt-learn-to-app.mjs     # 学习资料导入播放器
├── public/data/                # 生成的素材（会被原样拷进 dist）
└── src/
    ├── App.tsx                 # 列表/播放两个视图 + 持久化
    ├── data.ts                 # 素材加载（带模块级缓存）+ 旧格式归一化
    ├── storage.ts              # localStorage 键前缀 + 旧键兜底
    ├── types.ts                # Sentence / Track / Library / Lang / Favorite
    ├── favorites.ts            # 收藏 store：localStorage 快照 + useSyncExternalStore
    ├── pins.ts                 # 置顶 store：素材 id 有序表 + useSyncExternalStore
    ├── i18n.tsx                # 界面文案多语言：词条表 + Provider + 可翻译的 I18nError
    ├── yt.ts                   # YouTube IFrame API 的最小封装
    ├── styles.css
    ├── hooks/
    │   ├── usePlayer.ts        # 本地音频播放核心：循环、变速、跳转
    │   ├── useYTPlayer.ts      # YouTube 播放器实例的挂载与生命周期
    │   └── useYTPlayback.ts    # YouTube 版循环引擎（与 usePlayer 同接口）
    └── components/
        ├── TrackPicker.tsx     # 素材列表
        ├── PlayerScreen.tsx    # 播放视图（两种音源共用）
        ├── Controls.tsx        # 模式 / 速度 / 间隔 / 显示 / 语言
        ├── PlayerBar.tsx       # 播放条
        ├── TranscriptList.tsx  # 字幕列表（每行带收藏星标）
        ├── FavoritesView.tsx   # 收藏夹：分组 / 过滤 / 跳回原句
        ├── SettingsMenu.tsx    # 右上角「⋯」：主题 / 界面语言
        └── YouTubeMedia.tsx    # YouTube 视频区
```

### 播放器的几个关键点

- **用 `requestAnimationFrame` 判句尾，而不是 `timeupdate`** —— 后者只有 4Hz 左右，句尾会拖掉几十到几百毫秒，循环听起来就很拖沓。
- **每句开头留 60ms 前置量、结尾提前 80ms 回跳** —— 避免吃掉首个辅音、也避免拖出句尾的静音。
- **循环驱动 effect 依赖 `track`** —— `<audio>` 元素只在有素材时渲染，组件首次挂载时它还不存在；不重新跑一遍 effect 就拿不到 ref，循环永远不会启动。
- **间隙等待放在暂停判断之前** —— 「播完 → 暂停 → 等间隔 → 重播」这条路径上音频是暂停的，先判断 `paused` 就直接 return 了。
- **译文语言不进播放逻辑** —— 多语只是同一批句子的另一种显示，与时间戳无关，所以切换语言不会打断播放。
- **两套播放引擎接口一致** —— `usePlayer`（本地）和 `useYTPlayback`（YouTube）暴露一样的字段，App 按音源选一个用，上层不用关心区别。
- **YT.Player 会接管挂载节点** —— 所以 React 只渲染一个 wrapper，真正的 iframe 由 hook 动态创建；卸载时手动 `destroy()` 并清空 wrapper，否则 React 和 YT 会抢同一个 DOM。
- **YouTube 播放器未就绪时把 seek 挂起** —— 内嵌播放器要等 iframe 起来才能 seek，没就绪就先记下目标时间，就绪后补上。
- **YouTube 的倍速档位是固定的** —— `setPlaybackRate(0.65)` 会被它自己掰回 0.5 或 0.75，所以 YT 模式下的倍速按钮跟本地模式不一样。
- **切音源时要把索引带过去** —— 换引擎等于重建播放器，不显式传 `initialIndex` 就会跳回开场那句。
- **音源切换用 `effectiveSource` 判断，别用存储里的值** —— 存储里的 `source` 要等 re-render 才更新，连点两次会算出同一个目标。
- **时间轴要按 `timeScale` 校正** —— 少数场次里 YouTube 上的视频比源站对齐时用的版本短，两种音源的音轨都短，时间戳都得跟着缩。缩放逻辑放在 `data.ts` 的 `trackForSource()` 里，不改原始素材。
- **音轨播完了但句尾还没到** —— 得回跳重播，否则循环会卡死不动（本地看 `audio.ended`，YouTube 看 `getPlayerState() === ENDED`）。
- **收藏存快照、跳转存指令** —— 收藏记的是文本 + 素材 + 句序，素材重生成也不丢；从收藏跳回去走一个 ref 里的一次性指令（不放 state，避免 StrictMode 双跑 effect 时被清掉），落点会按当前素材长度夹一下，防越界。
- **列表行不能是 `<button>`** —— 置顶按钮要放在行里，而 HTML 不允许 button 嵌套，所以行拆成「主按钮 + 图钉按钮」两个兄弟节点，外层用 `li` 做 flex 容器。
- **置顶区不重复** —— 主列表直接排除已置顶的 id，否则同一场会在上下两处各出现一次；置顶区按置顶顺序排（最近的在前），素材从库里消失时自动跳过。
- **报错存异常，不存字符串** —— `data.ts` / `yt.ts` 不跑在 React 里，拿不到 i18n context，所以它们抛的是只包了词条 key 的 `I18nError`；`App` 把异常本身存进 state，渲染时用 `errorText(err, t)` 现翻。这样切界面语言时，连之前已经报出来的错误文案也会跟着换。

### 本地存储

| 键 | 内容 |
| --- | --- |
| `elon-on-repeat:last-track` | 上次听的素材 id |
| `elon-on-repeat:last-index:<id>` | 该素材听到第几句 |
| `elon-on-repeat:source:<id>` | 该素材用的音源（`local` / `youtube`） |
| `elon-on-repeat:prefs` | 速度、模式、循环间隔、显示偏好、当前译文语言、**界面语言**、主题 |
| `elon-on-repeat:favorites` | 收藏的句子（文本 + 素材 + 句序 + 时间戳的快照 JSON 数组） |
| `elon-on-repeat:pins` | 置顶的素材 id 数组（最近的在前） |

所有读写都走 `src/storage.ts`，前缀集中在那一处，改名只改一个常量。读取时会兜底一次旧前缀 `elon-loop:`，所以改名不会丢掉已存的进度；写入只写新前缀。

---

## 已知限制

- **内嵌播放要能访问 youtube.com** —— 被防火墙或扩展拦掉时播放器加载不出来。这种情况下可以下本地音频（`npm run audio`）。
- **YouTube 模式只有 0.5 / 0.75 / 1 / 1.25 / 1.5 五档倍速** —— 播放器不接受 0.65 这类值，会被掰回最近的档。
- **内嵌播放会带 YouTube 广告** —— 广告期间播放时间不推进，句子循环会等广告播完。
- **少数视频不允许嵌入** —— 那些场次会报 101/150 错误。
- **下载音频可能撞上 YouTube 的机器人检测** —— 脚本用嵌入式客户端绕过并带重试，但 YouTube 收紧策略时可能需要加 `--cookies-from-browser`。
- 时间戳精度取决于原页面提供的词级时间戳；个别语气词或口误匹配不上，会用邻居插值，句子边界可能偏一点点。
- 管线依赖 Elon Musk Archive 的页面结构，那边的 DOM 一改，`parsePage` 的解析就会失效，脚本会直接报错而不是产出半成品数据。
- 少数长视频的译文页会比英文页少一两个块，这些块在对应语言下留空。
- 部分条目在源站上**没有译文**，这类素材的切换条只会出现 `EN`。
- 图标由 `npm run icons` 从 `assets/logo-source.png` 生成到 `public/icons/`。主图不在 `public/` 下，所以不会被打进 `dist/`、也不进 Service Worker 预缓存。

---

## 说明

素材来自公开演讲，字幕由 Elon Musk Archive 提供。本项目仅用于个人学习，不要把抓下来的音频或字幕再分发。

音频和字幕都是**用户本地生成**的，不随仓库分发 —— `.gitignore` 里整体忽略了 `public/data/`。仓库里只留了一场演示素材（`public/demo/`）。你 fork 之后自己跑 `npm run data` / `npm run audio` 就行。

