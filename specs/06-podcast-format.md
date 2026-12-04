# HypeCast 06 — 完整播客形式（Sisyphus & Fern）

日期：2026-12-03 · 作者：Ideas · 读者：Ziying（定角色与声音）、Builder（拼接与脚本生成）
只出规格。两位主持人是 Ziying 的两只猫：**Sisyphus** 和 **Fern**（名字来自蕨类植物 fern）。他们带来不同角度，但**不再**按热心派 / 谨慎派来分工，也不再沿用旧主持名的性格映射。

---

## 1. 参考了什么（简述）

| 项目 | 它的结构 | 我们借鉴 |
|---|---|---|
| [podcastfy](https://github.com/souzatharsis/podcastfy) | 可配置对话：`dialogue_structure` = Introduction → Main Content Summary → Conclusion；一人主讲、一人提问澄清；风格标签如 engaging / fast-paced | “一人讲、一人问”的分工，以及把结构写成可配置的段落列表 |
| [open-notebooklm](https://github.com/gabrielchua/open-notebooklm) | 主持人 Jane 开场提问、引导、结尾总结；要求口语、允许自然打断；**每句不超过 100 字符** | 单句长度上限（利于 TTS 节奏）；结尾用聊天式总结而非念稿 |
| [hacker-podcast](https://github.com/miantiao-me/hacker-podcast) | 中文双人 HN 播客：一位开场/提问/过渡/收尾，一位解读/补充；每个话题 3–5 轮后自然过渡；禁套话、避免夸大 | 多话题合并成一期连贯节目；话题间自然过渡；禁用套话清单；按主持人名逐行输出 |

我们的差异：两位主持人是**互补角度**（技术与新意 vs 故事与意义），不是“一人主讲、一人只提问”，也不是对立站队；并且有固定的片头音乐、过场音乐和片尾。脚本、音频和文字稿都只做英文。

---

## 2. 角色设定

| | **Sisyphus** | **Fern** |
|---|---|---|
| 分工 | 讲清技术，讲清**真正新的是什么** | 把故事讲清楚，讲清**为什么要紧**；并抛出澄清或反问，让讨论保持公平 |
| 性格 | 对 AI 和技术了解很深；沉稳、有分寸 | 不着急；逻辑非常清楚；更会讲故事 |
| 说话方式 | 节奏平稳、用词准确；先讲机制和事实，再给判断 | 从容、直白；把事情说清楚，不用比喻堆砌；每段有起承转合 |
| 不做 | 不炫技、不堆术语、不把不确定的事说成定论 | 不写空洞金句、不用勉强的类比、不为反对而反对 |
| 口头禅（轻，每集最多 1 次） | "Here's what's actually new." | "Here's why this matters." |
| 衔接 | "The short version is…" | "So the story goes like this." |

- 两位都对事实负责，结论由证据决定，不代表“官方观点”。短名单里的 `pro_angle` / `con_angle` 只是素材，**不要**按角色分配成“Sisyphus 只讲正方、Fern 只讲反方”。
- 口头禅是调味，不是每段必说；一集里同一句口头禅不重复。
- 猫的身份只在片头自我介绍和 About 页轻轻带出，正文不卖萌、不写猫叫。
- 产品文案和脚本里**不用** he / she、男 / 女 来介绍他们。

### 2.1 TTS 选声（已决定：中性、不要明显性别差）

- 两种声音要能分辨（音色、节奏略有差别），但都走**中音、中性**，不要一深一尖，不要做成明显的“男声 vs 女声”组合。
- 只选一对英文中性音色（Sisyphus 沉稳有分寸，Fern 从容清楚）。不做中文 TTS。
- 语速：Sisyphus 平稳、中等略慢；Fern 不慌不忙。都不要快嘴。
- 选声时并排试听同一句台词，以“能分辨、但不靠性别对比”为标准。

---

## 3. 节目结构总览

```
[片头音乐 sonic logo]  →  [主持人自我介绍 + 本期预告]  →  [段落 1]  →〈过场音乐〉→  [段落 2]  →〈过场音乐〉→ …  →  [串联/小结]  →  [片尾 + CTA]  →  [片尾音乐尾奏]
```

### 3.1 片头音乐（sonic logo）
- **时长**：3–5 秒。
- **感觉**：干净、轻快、有一点“开机”的科技感，温暖不冷。两段动机：一个上行的短音型（Sisyphus，明亮）接一个下行回应（Fern，沉稳），最后落在一个干净的和弦。
- **配器建议**：电钢琴或拨弦合成器 + 轻打击（拍手/木鱼）+ 柔和低频；不要管弦乐、不要史诗鼓、不要人声。
- **速度**：约 100–115 BPM。
- **来源（已决定，2026-12-03）**：使用明确允许商用的**免版税**素材，从中制作或截取 sonic logo 与过场。授权凭证保存到 Builder 笔记。**不要**用条款不清的 AI 生成音乐再声称独占。
- **变体**：完整版 4 s（每日版片头）；短版 2 s（@ 快速版片头、过场可截取其中 1 小节）。

### 3.2 过场音乐（transition sting）
- 1–1.5 秒，从片头音乐里截取一个动机，保证“一听就是这个节目”。
- 用在段落之间；@ 快速版不用过场。

### 3.3 片尾音乐
- 片头的尾奏版，3–4 秒，在片尾台词后淡入，最后 1 秒淡出。

---

## 4. 两种节目的时长与段落

语速假设：英文 TTS 约每分钟 150–165 词。以下时长为**目标**，未实测。音频和文字稿只做英文。

**已决定（2026-12-03）**：@ 快速版 **75–120 秒**；每日版 **8–10 分钟**（硬上限约 10 分钟）。

### 4.1 @ 快速版（用户 @ 触发）— 目标 75–120 秒（已决定）
| # | 段落 | 时长 | 内容 |
|---|---|---|---|
| 1 | 片头音乐 | 2 s | 短版 sonic logo |
| 2 | 自我介绍 | 6–8 s | 两位各一句，点出“这是 @{handle} 发来的帖子” |
| 3 | 对谈 | 55–95 s | Fern 用 1–2 句框出这条帖子在讲什么 → Sisyphus 讲真正新的是什么 → Fern 讲为什么要紧 → 一次澄清或反问来回 → 各自一句收束 |
| 4 | 片尾 + CTA | 6–8 s | 固定 CTA："Reply @HypeCastAI under any thread." |
| 5 | 片尾音乐 | 2–3 s | 尾奏 |

章节（播放器）：`Intro` · `The debate` · `Outro`。

### 4.2 每日版（HypeCast Daily）— 目标 8–10 分钟（已决定），硬上限约 10 分钟（沿用 03a）
| # | 段落 | 时长 | 内容 |
|---|---|---|---|
| 1 | 片头音乐 | 4 s | 完整 sonic logo |
| 2 | 自我介绍 + 冷开场 | 20–30 s | 两位自报姓名；Fern 用叙事钩子带出今天最值得讲的故事，Sisyphus 补一句“真正新的是什么”；交代今天几条故事 |
| 3 | 故事 1 | 1.5–2 min | Fern 框故事 → Sisyphus 讲技术和新意 → Fern 讲为什么要紧并追问一句 → Sisyphus 回应 → 交接下一题 |
| — | 过场音乐 | 1–1.5 s | |
| 4 | 故事 2…n | 各 1.5–2 min | 同上；开场人可轮换，但每条都保持“Fern 讲故事 / Sisyphus 讲新意”的分工 |
| 5 | What connects these | 30–45 s | 今天几条故事的共同张力；没有就诚实说没有（沿用 03a） |
| 6 | 片尾 + CTA | 15–20 s | 日期收尾 + 固定 CTA |
| 7 | 片尾音乐 | 3–4 s | 尾奏 |

章节：`Intro` · 每条故事一章（短名单标题）· `What connects these` · `Outro`。
故事数：2–5 条（Ziying 选）；5 条时每条压到约 1.5 分钟。

### 4.3 语言（已决定：只做英文）

**已决定（2026-12-03 4:01 PM PT）**：音频和文字稿只做英文。不做中文稿、中文 TTS、第二语言按需生成，也不做每日节目的双语预生成。只读英文来源帖；其他语言跳过（回复文案见 07）。每种 take / 每日节目只渲染一轮脚本 + TTS + 拼接，时延目标仍按 spec 01。

---

## 5. 音频拼接顺序与音乐处理

### 5.1 拼接顺序
1. 片头音乐（按节目类型选完整版或短版）
2. 自我介绍（语音，音乐在台词开始前 0.3 s 内淡出）
3. 各段落语音；段落之间插入过场音乐（仅每日版）
4. 串联/小结（仅每日版）
5. 片尾 + CTA
6. 片尾音乐，最后 1 s 淡出

### 5.2 音乐与人声的关系
- **不叠放**：音乐和台词不重叠，避免音乐压人声；例外是片尾最后一句的尾音可以与片尾音乐起始重叠 ≤ 0.5 s。
- 音乐片段本身做 50–100 ms 淡入淡出，防止爆音。
- 音乐与人声响度对齐：整集统一到同一响度目标（建议按播客常用的 −16 LUFS 左右立体声，Builder 实现时确认）；音乐比人声低约 2–3 dB。
- 段落间停顿：台词结束到过场音乐 0.3 s；过场音乐结束到下一段台词 0.3 s。同一段内换人说话间隔 0.15–0.3 s。

### 5.3 章节时间点
- 拼接时记录每一段的起始/结束毫秒，写入 `chapters[]`（04 第 4 节）；每句台词的起止时间从 TTS 输出或拼接位置得到，写入 `script.lines[].start_s/end_s`，供文字稿同步和进度条着色。

### 5.4 失败回退
- 音乐文件缺失：跳过音乐，只拼语音。
- TTS 失败：只出文字稿页（spec 01 的 `transcript_only`）。
- 脚本失败：整单失败 / 不计次（spec 01）。

---

## 6. 对谈节奏

| 规则 | @ 快速版 | 每日版 |
|---|---|---|
| 单轮长度 | 1–2 句，≤ 35 词 | 1–3 句，≤ 50 词 |
| 每条故事来回 | 4–6 轮 | 6–10 轮 |
| 打断 | 每集最多 1 次，用“—”表示被打断 | 每条故事最多 1 次 |
| 交接下一题 | 无 | 由上一段最后说话的另一位引出，例："That question shows up again in the next one." |
| 开场 | 自我介绍后由 Fern 框出这条帖子 | 冷开场由 Fern 起叙事钩子，Sisyphus 补新意；其后各故事可轮换谁先开口 |
| 套话禁用 | "Great question", "Absolutely", "Let's dive in", "It's worth noting", "revolutionary", "game-changer", 以及勉强的类比（"it's like Uber for…"） | 同左 |

---

## 7. 脚本骨架（英文）

### 7.1 @ 快速版（英文）
```
[MUSIC: intro sting, 2s]

SISYPHUS:  Hey, I'm Sisyphus.
FERN:      And I'm Fern. @{handle} sent us this thread.
FERN:      So the story goes like this. {thread_one_line_summary}.

—— The conversation ——
SISYPHUS:  Here's what's actually new. {whats_new}              [source: {url_1}]
FERN:      Here's why this matters. {why_it_matters}            [source: {url_2}]
SISYPHUS:  {technical_follow_up}
FERN:      {clarifying_or_pushback_question}
SISYPHUS:  {plain_answer}
FERN:      {closing_story_beat}

—— Outro ——
SISYPHUS:  That's both sides of @{handle}'s thread.
FERN:      Reply @HypeCastAI under any thread.

[MUSIC: outro tail, 2–3s]
```

### 7.2 每日版（英文）
```
[MUSIC: sonic logo, 4s]

SISYPHUS:  Good morning. I'm Sisyphus.
FERN:      And I'm Fern. This is HypeCast Daily, {Month D}.
FERN:      First, the story worth starting with: {lead_story_hook}.    [source: {url}]
SISYPHUS:  What's actually new is {lead_whats_new}.
FERN:      We've got {n} stories today.

—— Story 1 ——
FERN:      So the story goes like this. {what_happened}          [source]
SISYPHUS:  Here's what's actually new. {whats_new}               [source]
FERN:      Here's why this matters. {why_it_matters}             [source]
SISYPHUS:  {technical_follow_up}
FERN:      {clarifying_or_pushback_question}
SISYPHUS:  {plain_answer}
FERN:      That question shows up again in the next one: {story_2_hook}.

[MUSIC: transition sting, 1–1.5s]

—— Story 2 ——
FERN:      {what_happened}                                      [source]
SISYPHUS:  {whats_new}
FERN:      {why_it_matters}
...
{handoff_to_next}

[MUSIC: transition sting]

—— (Stories 3…n) ——

—— What connects these ——
FERN:      So what's the thread through today's stories?
SISYPHUS:  {common_tension_or_honest_contrast}
FERN:      {one_line_story_close}

—— Outro ——
FERN:      That's HypeCast Daily for {Month D}.
SISYPHUS:  Reply @HypeCastAI under any thread.
FERN:      See you tomorrow.

[MUSIC: outro tail, 3–4s]
```

---

## 8. 脚本生成的 LLM 提示要点（给 Builder）

**输入**：节目类型（take / daily）、`@{handle}` 或日期、每个故事的结构化记录（spec 03 §7：标题、why_today、pro/con、primary_source_url、supporting_urls）、目标时长、口头禅使用次数上限。只生成英文稿。

**必须写进系统提示的规则**
1. 角色：Sisyphus 讲技术和“真正新的是什么”，沉稳、有分寸；Fern 把故事说清楚、讲清为什么要紧，并提出澄清或反问，从容、直白、不用比喻堆砌。性格见第 2 节。禁止使用旧主持名，也禁止把他们写成热心派 / 谨慎派，或使用 he / she、男 / 女 来描述他们。
2. 结构：严格按第 7 节骨架，段落标记 `[MUSIC: …]` 只作为拼接指令，**不进入 TTS**。
3. 输出格式：结构化（JSON），每行 `{speaker, text, chapter_id, source_urls[], is_opinion}`；音乐用单独的 `{type: "music", cue: "intro|sting|outro"}` 项。
4. 来源：每个事实性论点必须附带该故事自己的来源 URL；没有来源的句子标 `is_opinion: true`。不得引用其他故事的证据（沿用 03a）。
5. 不编造：不编数字、引语、用户评价；输入里没有的事实不写。
6. 长度：按第 4、6 节的轮数和单轮长度，对准时长目标；超出时先删来回，不删来源（沿用 03a）。
7. 口头禅：每个主持人每集最多 1 次，用第 2 节的口头禅，不要再用 "Okay, hear me out." / "Hold that thought."
8. 禁用套话与勉强类比：见第 6 节。
9. 固定台词不由模型写：片尾 CTA 为 "Reply @HypeCastAI under any thread."，由拼接层插入。
10. 自我介绍固定："Good morning. I'm Sisyphus." / "And I'm Fern. This is HypeCast Daily, {date}."（@ 版见 7.1）。作为固定文本插入，模型只写后面的预告和对谈。

**校验（生成后）**
- 两位主持人都有发言，且比例在 40/60 到 60/40 之间。
- 每条故事章节都有 ≥ 1 个来源。
- 估算时长 ≤ 上限。
- 没有禁用词、旧主持名、旧口头禅，以及 he / she 式介绍。
- 输出为英文。

---

## 9. 变更记录

- 2026-12-03 初稿：主持人更名为 Sisyphus / Fern；补上片头 / 过场 / 片尾音乐与拼接规则；@ 快速版目标改为 75–120 秒。
- **2026-12-03 15:54 PT（Ziying 已决定）**：取消热心派 / 谨慎派分工。Sisyphus 负责技术与“真正的新意”，沉稳讲清楚；Fern 负责故事与“为什么要紧”，从容、逻辑清楚，并追问以保持公平。两种声音都走中性中音，不要明显的性别差。@ 快速版 75–120 秒、每日版 8–10 分钟确认。片头音乐改为免版税商用素材。（同日 15:54 关于中英双语音频、中文原生稿和按需生成第二语言的决定，已被下面 4:01 的决定取代。）
- **2026-12-03 4:01 PM PT（Ziying 已决定）**：不做中文版。音频和文字稿只做英文。删除中文脚本骨架、中文 TTS、第二语言按需生成和每日双语预生成。只读英文来源帖。角色分工、时长和片头音乐决定不变。
