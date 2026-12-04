# HypeCast 05 — 编辑式拼贴、Display 衬线与轻量交互

修订日期：2026-12-03（Pacific Time）
状态：最新视觉反馈整合。**替代**旧 05 的 Inter Tight 标题、仅两种强调色、粉嫩弥散背景，以及上一轮夸张大猫形象。

## 1. 方向

风格名：**Editorial cut-paper collage / Mid-century modern poster / Neo-retro editorial**。

中文：编辑式剪纸拼贴、现代主义海报、带复古印刷质感的当代排版。它是宽泛视觉分类，不是声称复制某位艺术家的作品。

- 浅色页面、干净对齐、细分隔、大面积可呼吸的空间。
- 标题采用 Display 衬线，正文轻量无衬线；字体的戏剧性主要留给节目封面。
- 封面大胆，页面冷静。首页标题适度，避免压过节目和播放入口。
- 保留用户明确喜欢的蓝色手掌封面、酸黄色环形图封面的风格与配色。
- 不使用黑色网页背景、糖果粉紫渐变、写实猫、拟物 3D 图标、厚重卡片堆叠。

## 2. 色彩

| 用途 | 色值 | 说明 |
| --- | --- | --- |
| 页面 | `#FAF9F5` | 近白、轻微暖色 |
| 文字 | `#22221F` | 柔和近黑 |
| 次文字 | `#6A6A61` | 保持阅读对比度 |
| 分割 | `#DCDCD3` | 细线 |
| 鲜橙 | `#F58646` | 封面、局部装饰 |
| 矢车菊蓝 | `#668CF5` | 封面、等待影子 |
| 深蓝 | `#2557DB` | 按钮与重要交互 |
| 酸黄 | `#E7ED72` | 封面可选底色 |
| 灰绿 | `#86BCA3` | 封面可选底色 |
| 土桃色 | `#F2B295` | 封面辅助色，不做全站粉色洗染 |

每张封面通常 2–3 个主要色块，整个系列可以多色。主持人不需要被永久绑定为蓝/橙身份标签。橙与浅蓝不用于小字号正文。

## 3. 字体与比例

- 当前 mock 标题：Bodoni Moda，500/600，少量斜体强调；正式可用相近 Display serif，经浏览器渲染确认。
- 正文：DM Sans，400/500；不要大段细至难读的字重。
- 首页主标题桌面约 52–78 px；手机约 51–56 px；不再用整屏 120 px 标语。
- 封面可用更大胆的字级、紧凑分行与留白；正文与控件不模仿封面的紧排。
- 长标题必须可换行，不能用固定高度截断；特殊字符与缩略图也要可读。
- 正式版建议使用本地字体/Next.js 字体机制以控制加载与布局偏移；mock 使用 Google Fonts，有系统回退。

## 4. 猫与等待动效

- 极简黑色剪影，圆眼或两点眼睛，三角耳；无需毛发、衣服、复杂表情或骨架装饰。
- 猫坐在电脑前，前爪交替上下轻动，偶尔眨眼，尾巴轻摆。
- 影子：橙、蓝与少量酸黄半透明形状慢速错位漂浮，不能遮挡文本。
- 不在封面上放猫，不让猫承担全部品牌识别。
- 静态图只能展示动画概念；实际 mock 的猫和背景使用代码动画。

## 5. 封面系统

### 构图

- 1:1 方形。
- 一组有意义的隐喻主体：椅子与聚光灯、手与控制、轨道与问号、打开的窗口等。
- 剪纸块面、略微不规则边缘、轻微颗粒、有限色板、明显负空间。
- 大字与主体分区，缩略图依然看得出主题。
- 品牌只需要小字 `HYPECAST DAILY` 或 `HYPECAST`；**禁止 Sisyphus / Fern 主持名，禁止猫**。
- 目前封面由代码原生 SVG/CSS 绘制，易于动画；还没有上传为 Supabase 图片。
- 正式每期生成新图，保持风格模板与版本号；允许封面失败时使用同系列默认图。

### 推荐生产方式

图像模型只生成**无文字插画底图**，标题、日期、品牌由模板排版。这样避免模型拼错标题，也能生成统一的 1:1 与 OG 图。若模型生成全幅封面，必须人工检查文本。

### 可直接给 Grok / 图像工具的英文提示词

```text
Create an original square editorial podcast-cover illustration for HypeCast.
Topic: {episode_topic}
Visual metaphor: {one_clear_metaphor}

Style: editorial cut-paper collage, mid-century modern poster composition,
contemporary neo-retro art direction. Bold flat shapes, slightly imperfect
cut-paper edges, subtle screen-print grain, clever negative space.

Palette: choose 2–3 harmonious colors from vivid orange #F58646, cornflower
blue #668CF5, acid yellow #E7ED72, muted sage #86BCA3, warm ivory #FAF9F5,
and charcoal #22221F. Use strong contrast. Not sugary or pastel pink.

Composition: one memorable metaphor, asymmetrical but balanced, readable
at thumbnail size. Reserve clean negative space in the upper-left third
for a large editorial display-serif title that will be added in code.

No text, no letters, no watermarks, no cats, no host names, no celebrity
faces, no photorealism, no 3D render, no generic AI brain/circuit clichés.
Do not reproduce an existing podcast cover or its exact arrangement.
Output: square 1600 × 1600 or larger, opaque background.
```

排版提示：大号高对比衬线标题；2–5 个词的短标题；安全边距 7–9%；品牌小字；禁止让两行标题压住主要图形。全幅封面最多保留一个装饰性短标签。

## 6. 播放控件与微交互

- 形状：列表按钮 44–46 px 圆角方形，约 14–15 px 圆角；主按钮 54–62 px，约 18–20 px 圆角。
- 图标用原生 SVG，播放/暂停共享同一个稳定节点；通过 opacity / transform 过渡，不频繁重建 HTML。
- 默认列表按钮为近白/灰，hover 轻微变浅蓝并抬升 1 px；按下约缩至 0.94，释放恢复。
- hover 仅作用在按钮自身，删除 `.archive-row:hover .row-play` 这类联动规则。
- 主按钮保持深蓝，hover 稍加深；不能鼠标靠近整行就突然变橙。
- 时长约 160–220 ms，缓动 `cubic-bezier(.22,1,.36,1)`。
- focus ring 清楚；暂停、终止、倍速、拖动与键盘都可用。
- 主时间线区有足够点击面积，视觉轨道细；hover 缩放拇指光圈，不放大整条布局。
- mini player 不能每 250 ms 重建按钮，否则可能丢失点击。
- 同时最多播放一个节目。真实版需监听 HTMLAudioElement 的状态，而非仅切换图标。

本轮直接用少量 CSS/SVG 完成，无需引入重型动画库。若后续需要复杂布局过渡，可评估 Motion，但不要为基本 hover 增加运行时依赖。

## 7. 动态与可访问性

- 封面聚光灯轻摆、图形缓慢错位；保持字不动，避免阅读困难。
- 等待猫连续打字，其他页面动态更少。
- 提供 Motion 开关，尊重 `prefers-reduced-motion`；不要闪烁、快速大幅移动。
- 可交互目标至少约 44 px；图标按钮有名称，状态可由屏幕阅读器读取。
- 手机无 hover 时仍能理解和点击；不可将必要信息只藏在 hover 中。
- 320 / 390 / 桌面宽度检查溢出、标题换行和封面比例。
