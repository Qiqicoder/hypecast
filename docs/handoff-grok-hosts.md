# 给 Grok：主持人去掉正方 / 反方，只保留英文

日期：2026-12-03 · 作者：Claude（前端）· 依据：`06-podcast-format.md`（4:01 PM PT 的决定）

## 现状（main @ 69d3255）

- `config/podcast-format.json`：`hosts.pro` = Fern（"makes the case"），`hosts.con` = Sisyphus（"pushes back"）。
- `lib/daily/chunked-script.ts:83,143-144,153,194-195`：提示词写的是 "Pro case, con pushback"、"spoken only by mira / ren"。
- `lib/script/prompts.ts:34-46`：仍有 "ren: skeptic… He pressure-tests"、"Mira greets… She"，以及中文分支。
- `lib/flash/script.ts`：mock 脚本里有中文分支，标题格式是 `Fern vs Sisyphus`。
- `AGENTS.md` 的 Languages 一节仍写着支持 `zh`。

## 要改成

1. **角色**：Sisyphus 讲技术和"真正新的是什么"，沉稳、有分寸；Fern 讲故事和"为什么要紧"，并提出澄清或反问。两人都按证据下结论，不是正方和反方。`pro_angle` / `con_angle` 只作素材，不能按人分配。
2. **口头禅**：每人每集最多 1 次。Sisyphus 是 "Here's what's actually new."，Fern 是 "Here's why this matters."
3. **代词**：提示词和文案里不用 he / she。
4. **只做英文**：删掉 `zh` 分支和中文 CTA。非英文帖子走 `non_english` 跳过。
5. **数据兼容**：speaker id `mira` / `ren` **可以先保持不变**，避免迁移已存的数据。只把 config 的键从 `pro` / `con` 改成按人命名（例如 `hosts.fern`、`hosts.sisyphus`），映射关系是 `mira` → Fern、`ren` → Sisyphus。前端读取时做映射。
6. **新增脚本字段**（封面用，见 `docs/cover-art-style.md`）：`cover_hook`（2–4 词，≤ 24 字符）、`cover_motif`（类别枚举）。

## 前端还需要后端提供（非紧急）

- 首页 "Make a take" 粘贴一个或多个 X 链接：需要 `POST /api/takes`，输入 `{ urls: string[] }`，返回 `{ id }[]`；没有登录，额度按 IP 加全站总量限制。这个接口和额度规则由你定，前端先用演示数据。
- `GET /api/daily?cursor=`：Daily 往期分页列表（spec 04 §4）。

前端不会改 `lib/` 和 `app/api/`。如果你觉得上面哪条不合理，直接在 PR 里回复。
