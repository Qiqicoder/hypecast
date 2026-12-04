# HypeCast 封面视觉风格（交给 Grok 生图）

日期：2026-12-03 · 作者：Claude（前端）· 读者：Grok（生图与后端接入）、Ziying（确认）
来源：Ziying 在 Codex 对话里确认的 mock 封面（`Hear me out.` / `Who's in control?` / `What if?` 三张），以及她的口头要求。本文**取代** `05-visual-direction-v2.md` 第 7 节的封面模板（两只猫 + 几何图形 + 主持人标记）。

---

## 1. 一句话

**剪纸拼贴 + 印刷质感 + 超大衬线标题。** 每期一张正方形封面，一个饱和底色、一个黑色剪影主物件、一两个对比色小物件，加一句很大的标题。看起来像独立杂志或唱片封面，不像科技产品插画。

## 2. 硬性规则（每张都要满足）

| 要 | 不要 |
|---|---|
| 正方形 1:1，交付 1200 × 1200 PNG | 横版、带边框、带白边 |
| 一个**满版饱和底色** | 渐变、光晕、霓虹、3D、发光 |
| 黑色（近黑）剪影作主物件，边缘略粗糙，像剪刀剪的纸 | 写实照片、光滑矢量、扁平图标风 |
| 1–2 个对比色小物件（蓝、橙、黄、奶油白） | 超过 4 种颜色 |
| 轻微纸张颗粒 / 丝网印刷（risograph）质感，轻微套印错位 | 干净的数码平涂 |
| 留出左上 40% 给大标题 | 物件塞满画面 |
| 主题用**物件和隐喻**表达（椅子、手、灯、行星、钥匙……） | **猫**、**人脸**、真人、主持人名字 Sisyphus / Fern、公司 logo、真实产品界面 |

## 3. 色板

近似值，取自 mock 截图。生图时用文字描述颜色，合成时用 hex。

| 名称 | Hex | 用途 |
|---|---|---|
| Tangerine 橘 | `#E5874F` | 底色 |
| Cobalt 钴蓝 | `#6A82E6` | 底色 / 小物件 |
| Acid 酸黄 | `#E2E77A` | 底色 / 小物件 |
| Sage 灰绿 | `#8FBBA3` | 底色（`A meeting of minds.` 那张） |
| Ink 墨黑 | `#1E1B18` | 主剪影、标题文字 |
| Cream 奶油白 | `#F5EEE4` | 光束、纸条、高光 |
| Signal 亮橙 | `#F26B1D` | 小面积点缀（火花、圆点） |

**配色规则**：底色四选一，按日期轮换（`dayOfYear % 4`），相邻两期不能同色。小物件从剩下的颜色里取 1–2 个，必须和底色形成对比：橘底配蓝，蓝底配黄或橙，黄底配蓝和橙，灰绿底配橙和蓝。黑色始终作主物件。

## 4. 版式（文字由代码叠加，不让图像模型写字）

```
┌────────────────────────────────┐
│ HYPECAST DAILY              ✳  │  ← 小号等宽/无衬线大写，字距 +0.12em，墨黑
│                                │
│ Hear                           │  ← 超大衬线标题，2–4 个词，2 行左右
│ me *out*.                      │     一个词用斜体；物件可以压住标题一角
│            ▲ 光束              │
│    [黑色剪影物件]   [蓝色小物件] │  ← 插画区，下 60%
│                 ┌───────────┐  │
│                 │A DIFFERENT│  │  ← 可选：一张略倾斜的奶油色小纸条标签
│                 │  ANGLE    │  │
└────────────────────────────────┘
```

- **标题文字** = 本期的 2–4 词钩子短语（`Hear me out.` `Who's in control?` `What if?`），**不是**完整节目标题。完整标题显示在网页上。需要脚本阶段多输出一个字段 `cover_hook`（≤ 24 字符）。
- 标题字体：高对比 Display 衬线（Playfair Display 900 或 Bodoni Moda；斜体词用同一家族的 Italic），字号约占画面宽度的 18%，行距 0.9。
- Take 封面的顶部标签换成 `HYPECAST TAKE`，右上角写 `for @{handle}`。
- **文字和物件的重叠**：大图（≥ 280 px 显示）里物件最多压住标题最后一个字母或句号，例如 `out.` 被灯压住。不能压住整个词：mock 里 `contr?` 被手挡住、`minds` 被底边截断，缩小后就读不出来了。
- **两个版本**：每期导出 `cover`（带标题，用在单集页、首页大卡和 OG）和 `cover_thumb`（同一张插画，不带标题，物件放大居中，用在列表的 72–96 px 缩略图）。列表行旁边已经有标题，缩略图上再写一遍字既多余又看不清。
- **为什么文字要由代码叠加**：图像模型经常拼错字、字体不稳定。插画由模型生成，文字层用现有的 SVG 封面模板合成，这样每期拼写一定正确、字体统一。

## 5. 主题 → 物件母题（固定库，保证系列感）

| 故事类别 | 物件 | 隐喻 |
|---|---|---|
| 新模型发布 | 聚光灯 + 空舞台 / 麦克风 | 登场 |
| 争议 / 观点对立 | 两把面对面的扶手椅 | 对谈、不同角度 |
| Agent / 自动化 | 一只伸出的手 + 火花 / 遥控器 | 谁在控制 |
| 芯片 / 算力 | 堆叠的方块、电源插头、闪电 | 能量 |
| 开源 / 开放权重 | 钥匙、打开的门、掀开的盒子 | 开放 |
| 政策 / 安全 | 栅栏、天平、警示锥 | 边界 |
| 研究 / 未来 | 带环的行星、望远镜、梯子 | 远方 |
| 融资 / 商业 | 硬币塔、天平、热气球 | 押注 |

每张最多 3 个物件。同一类别连续两期出现时，换一个物件或换构图（俯视 / 侧视 / 特写）。

## 6. 生图提示词模板（只生成插画，不含文字）

```
Square 1:1 editorial illustration for a podcast cover, paper cut-out collage style.
Flat solid {BG_COLOR} background filling the whole frame.
Main subject: {MAIN_OBJECT} as a near-black ink silhouette with slightly rough, hand-cut paper edges.
Accent objects: {ACCENT_OBJECTS} in {ACCENT_COLORS}.
Optional cream paper element: {CREAM_ELEMENT}.
Composition: objects sit in the lower 60% and right side; keep the upper-left 40% empty and calm for a large headline added later.
Texture: subtle risograph print grain, slight ink misregistration, matte paper.
Mood: bold, witty, magazine / record-sleeve, calm confidence.
No text, no letters, no numbers, no logos, no cats, no animals, no people, no faces, no gradients, no 3D, no glow, no photorealism.
```

**示例（对应 mock 的三张）**

| 期 | BG_COLOR | MAIN_OBJECT | ACCENT | CREAM |
|---|---|---|---|---|
| Hear me out. | tangerine orange | two armchairs facing each other | small cobalt-blue table lamp | a cream spotlight beam from a black stage light, top right |
| Who's in control? | cobalt blue | a black hand reaching up | acid-yellow circle behind it, small orange spark | none |
| What if? | acid yellow | a black ring around a planet | cobalt-blue planet, small orange circle with a cream play triangle | none |
| A meeting of minds. | sage green | two armchairs facing each other, closer together | small cobalt-blue lamp | a cream spotlight beam |

## 7. 接入流程（建议，Grok 定实现）

1. 脚本阶段输出 `cover_hook`（2–4 词）和 `cover_motif`（第 5 节的类别）。
2. 生成插画：按第 6 节模板生成 1 张，最多重试 2 次。
3. 用现有 SVG 封面模板叠加标签和标题，导出 PNG。
4. 上传到 Supabase：`{bucket}/covers/{episode_id}-{version}.png` 和 `{episode_id}-{version}-thumb.png`，写入 `pending_cover_url`，和音频一样走 pending → swap，不覆盖线上封面。
5. 另导出 OG 横版 1200 × 630：左边放封面，右边放标题和日期，同样存 Storage。
6. 失败回退：用纯色底 + 大标题的纯排版封面（现有 SVG 路径），不阻塞发布。
7. Take 封面：可以先只用纯排版版本（不生图），控制成本，之后再决定。

## 8. 前端如何使用

- 前端只读 `cover_url`（1:1）和 `og_image_url`。封面在 Daily 列表里缩到 72–96 px，所以**主物件要大、轮廓要清楚**，缩小后也能认出来。
- 前端会给封面加 12 px 圆角和轻微的悬停动效。图片本身不需要圆角，也不需要阴影。

## 9. 待 Ziying 确认

- [ ] 标题字体：Playfair Display 还是 Bodoni Moda？（mock 用的是高对比 Didone，两者都接近）
- [ ] 封面上的大字用钩子短语（如 `Hear me out.`），还是用完整节目标题？
- [ ] 是否需要更多参考图（ChatGPT 对话里的截图），补充到第 6 节的示例里。
