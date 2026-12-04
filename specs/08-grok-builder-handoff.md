# HypeCast — 给 Grok / Builder 的最新交接

日期：2026-12-03（Pacific Time）
分支：`codex/compact-web-mock`
基础 main：`6da7df283a2ead000d30d7a877620787fd971c7a`

## 可直接粘贴给 Grok

> 请先读取这个分支的 `specs/04-site-architecture.md`、`specs/05-visual-direction-v2.md`、`specs/06-podcast-format.md`、`specs/07-content-design.md` 和本文件。它们记录了 Ziying 最新决定，覆盖旧的六页面公开导航方案。代码预览在 `prototypes/hypecast-web/`。
>
> 网站缩为两个主入口：打开首页就是最新 Daily 与往期；Make a take 是一个大输入框，可粘贴多个 X 帖子链接。没有注册、SSO、My page、个人历史或账户记忆。核心仍是 X 上 @HypeCastAI 后获得结果链接。About、Report、作者信息合并成极轻页脚，链接 Ziying 和 @HypeCastAI，解释在 X 上。
>
> 等待与播放仍保留 `/e/<id>` 同一结果页，Daily 单集保留 `/d/<date>`，但它们不是额外导航栏目。请保留线上旧链接兼容，不直接删除历史数据。
>
> 视觉已经偏向 Display 衬线标题 + 简洁正文 + 鲜橙/蓝/酸黄/灰绿的编辑式剪纸海报。用户特别喜欢当前蓝色手掌与酸黄轨道封面。封面不放猫或主持人名字。猫只用于等待页，极简剪影敲键盘，后方漂浮叠影。不要恢复粉嫩渐变或写实猫。首页标题已缩小，内容更紧凑。
>
> 播放按钮必须保持 DOM 稳定，只有按钮自身 hover 才变化，细腻的圆角、按下、focus、播放/暂停过渡。不要再用整行 hover 改按钮颜色。当前 mock 已实现这些交互，但音频仍是明确标识的模拟时间线。
>
> 请在独立分支处理后端：匿名多链接任务、来源与真实音频时间点、封面生成并上传 Supabase。先和前端核对返回字段。网页粘贴不等于授权向 X 发帖；不要改 X 发帖开关或提高额度。不要把 service-role key 放进浏览器。封面生成失败用默认封面，不能让已上线节目消失。保持 pending → 成功后 swap 的现有机制。通过 PR 交接，别同时直接 push main。

## 1. 当前已实现与未实现

已实现：独立无构建 mock、Daily 首页/列表、匿名多链接输入、校验与去重、等待/完成/失败/仅文字演示、播放器交互、动态代码封面、极简猫动画、紧凑页脚。

未实现：真实 X 读取、真实生成任务、音频、生产封面生成、Supabase 上传、匿名限流、Next.js 正式页面迁移。没有修改生产 API、数据库、cron、token、发帖规则。

## 2. 封面怎么协作

### 可以做到，但不是 ChatGPT 自动同步

ChatGPT/ImageGen 可以制作每期插画；图片要由一个明确的服务端或受控上传步骤写入 Supabase，再关联到 episode。聊天里生成图片不等于自动入库。本次没有 Supabase 连接或上传，也没有申请生产密钥。

### 两种可行流程

1. **编辑审核流程**：Builder 给出 episode ID、标题、摘要、视觉隐喻 → ChatGPT/Gemini/图像工具生成 → Ziying 选图 → Builder 受控上传并更新 episode 的封面引用。
2. **自动流程（后续实现）**：后端 worker 使用已配置图像 API → 保存图片 → 排版标题 → 上传版本化对象 → 记录 pending 封面 → 成功后与节目一起发布。模型、费用和凭证由 Builder 配置，不假设聊天订阅自动提供 API 服务。

建议先用流程 1 验证风格，再考虑流程 2。不要在每次访问页面时重新生成封面。

### Storage 建议（提案，未执行）

- 桶名可单独使用 `hypecast-covers`，避免改变现有私有音频桶的权限。
- 路径：`episodes/<episode-id>/<cover-version>/cover.webp`；OG 图：同版本下 `og.webp`。
- 写入新路径；不要覆写 live 版本。上传和校验成功后更新数据库引用。
- `cover_version` 可以是内容 hash 或不可重复版本号，避免 CDN 缓存旧封面。
- 先确认公开封面是否可用公开桶；如保持私有，由后端签名或代理。私有桶不能直接假设 `getPublicUrl` 就能访问。
- 前端读 `cover_url`、`cover_alt`；不得接触上传用 service-role key。
- 优先 WebP/JPEG，1:1；OG 1200×630 单独模板；保留可重复生成的原始 prompt 与风格版本。
- 图片失败回退到代码生成的默认系列封面；替换失败时保留 live 封面。

Supabase 依据：
- https://supabase.com/docs/guides/storage/uploads/standard-uploads
- https://supabase.com/docs/guides/storage/serving/downloads

## 3. 封面风格与 prompt

风格关键词：**editorial cut-paper collage, mid-century modern poster, neo-retro editorial, subtle screen-print grain, bold display-serif typography**。

完整可复用英文提示词在 05。生成无字图，再由代码加标题，避免模型错字。不能每一期都复用相同椅子构图；按主题换主体，保持色彩和排版系统。

## 4. 数据契约建议

与现有字段做兼容映射后再实现，以下不是当前 API 的事实描述：

```ts
type PublicEpisode = {
  id: string;
  kind: 'take' | 'daily';
  status: 'queued' | 'reading' | 'writing' | 'voicing' | 'almost_ready' |
          'ready' | 'failed' | 'skipped';
  title: string;
  summary?: string;
  date?: string; // Pacific calendar day for Daily
  audio_url?: string;
  duration_s?: number;
  transcript_only: boolean;
  cover_url?: string;
  cover_alt?: string;
  cover_version?: string;
  chapters: Array<{id:string; title:string; start_s:number; end_s:number}>;
  lines: Array<{speaker:string; text:string; start_s:number; end_s:number;
               source_urls:string[]; is_opinion:boolean}>;
  source_posts: Array<{id:string; url:string; author?:string}>;
  origin: 'x_mention' | 'web_paste';
  error?: {code:string; message:string; retryable:boolean};
};
```

- 多链接：mock 将多帖子合成一个 take；生产是否合成一个或分别输出，Builder 需和产品核对。
- 创建接口必须再次服务端校验 URL、去重、限流，不信任前端验证。
- 无账号不等于没有服务端持久化。任务与结果可以持久化；不承诺个人账户和历史。
- 公开任务 URL 不应暴露私密内容或凭证。不可用输入的 handle 当作身份认证。
- 音频提供真实 Content-Type、Range 与稳定版本 URL，进度条读取实际音频时长。
- 一次只播放一个 audio；seek 在 metadata 可用后执行；错误/超时可恢复。

## 5. 尚待产品或后端确认

- 匿名网页入口正式开放范围与成本上限。
- 多链接合并语义、最大条数、限流；mock 的 5 条不是生产政策。
- 封面采用人工审核上传还是自动 API；图片模型与预算。
- 历史用户页面链接的兼容策略。
- 时长维持 06 最后明确的 75–120 秒 / 8–10 分钟目标，当前 mock 样例不是实测数据。

## 6. 合作规则

Codex 负责前端原型与文档，Builder 负责后端和持久化。双方独立分支、PR review 后串行合并；不 force-push main。正式合并前重新对齐最新 main，并检查 AGENTS.md。
