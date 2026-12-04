# HypeCast 07 — 精简后的内容与文案

修订日期：2026-12-03（Pacific Time）
状态：替代旧 07 中 About / 用户页 / 多重营销区块对应的公开网站文案。X 的发帖权限、停止、去重与限额机制不因文案变更而改变。

## 1. 品牌语气

简洁、具体、好奇、平静。视觉可以大胆，功能文案必须清楚。不把访客当成已登录用户，不承诺个人历史，不把演示内容当真实来源。

主持人沿用：Sisyphus 讲技术与新意；Fern 讲故事与意义。不固定分成支持派/反对派，不通过 he/she 或男/女作角色介绍。

## 2. 网站文案

| 位置 | 英文 |
| --- | --- |
| 导航 | Daily / Make a take |
| 首页眉标 | HYPECAST DAILY |
| 首页标题 | A little more perspective. |
| 首页说明 | AI stories. Two perspectives. A fresh conversation, every day. |
| 最新一期 | Latest episode |
| 最新播放 | Listen to the conversation |
| 往期标题 | Previously, on HypeCast. |
| 加载更多 | More episodes |
| 轻量 CTA | A thread on your mind? |
| 创建页标题 | What’s on your mind? |
| 创建页说明 | Drop in a post. Give it another perspective. |
| 输入提示 | Paste an X post link here… One link, or a few that belong together. |
| 提交 | Make a take |
| 身份说明 | No account. No personal history. Just a link to your take. |
| 替代入口 | Reply @HypeCastAI under a thread on X. |
| 复制成功 | Copied @HypeCastAI |
| 等待标题 | A thought is taking shape. |
| 阶段 | Queued / Reading / Writing / Recording / Almost ready |
| 网页等待说明 | Your result will appear here. Keep this link to return to your take. |
| X 等待说明 | We’ll reply on X when it’s ready. |
| 失败 | This take couldn’t be made. Try again or edit your links. |
| 仅文字 | Audio isn’t available. Read the conversation below. |
| 空往期 | No episodes yet. Check @HypeCastAI for the next conversation. |
| 音频错误 | Couldn’t load the audio. Try again, or read the transcript. |
| 作者署名 | Created by Ziying Qi |
| 披露 | AI-generated voices & scripts |
| X 链接 | @HypeCastAI |

作者链接 `https://x.com/ziying_qi`；产品链接 `https://x.com/HypeCastAI`。不再同时堆 About、Report a problem、Built by 和独立 handle 多行。

### 表单错误

- 空值：`Paste at least one X post link to get started.`
- 非帖子：`Use complete https://x.com/name/status/123 post links, one per line. Profile links and other websites aren’t supported.`
- 重复：`Duplicate links removed.`
- mock 超过 5 条：`This preview supports up to 5 unique posts at a time.` 正式上限由 Builder 确定，不将 mock 数字直接当产品政策。

### 播放标签

- Play / Pause + 节目标题（无障碍名称）。
- Back ten seconds / Forward ten seconds。
- Transcript / Sources / Copy link。
- 不用“你当前账户”“你的历史”“剩余次数”描述匿名网页访客。

## 3. X 回复模板（建议文案，未上线）

仍使用固定模板与变量，不由模型临时写。保留发送开关、限额、去重、stop 与原有审核规则。URL 按 X 的链接计数规则检查，handle 最长 15 字符；发送前校验总长。

### 即时回复 R0

```text
@{handle} Got it. A fresh perspective is taking shape. Follow along: {take_url}
Automated · built by @ziying_qi
```

### 完成 R1

```text
@{handle} Your take is ready. Listen, read, and follow the sources: {take_url}
Automated · built by @ziying_qi
```

### 仅文字

```text
@{handle} The conversation is ready in writing. Audio isn’t available this time: {take_url}
Automated · built by @ziying_qi
```

### 失败 / 不支持

```text
@{handle} {reason_text} It doesn’t count toward your 3 today.
{take_url}
Automated · built by @ziying_qi
```

reason 文案：

| reason | 文案 |
| --- | --- |
| failed | We couldn’t make this take. |
| protected | This thread is from a protected account, so we can’t read it. |
| deleted | We can’t find that post. It may have been deleted. |
| non_english | We can only read English threads for now. |
| timeout | This one took too long, so we stopped. |

### 限额 / 裸 @ / 重复 / 停止

- 限额：`You’ve used your 3 takes today. Try again after midnight PT.` 可附产品首页；不引导到 My page。
- 裸 @：`Reply to or quote a post with @HypeCastAI to turn it into a conversation.` 附首页。
- 重复：`We’ve already made a take on this thread: {take_url}`。
- 停止：`Got it. We won’t reply to you again.` 不承诺保留个人主页。
- 这些仅为改版文案；实际模板长度、自动前置 handle、披露与历史兼容由 Builder 测试。

## 4. Daily 发帖

```text
HypeCast Daily · {date}
{episode_title}

{n} stories. A little more perspective.
{episode_url}
```

网站首页变成 Daily 列表不代表新授权自动向 X 发帖。Daily 发布帖仍遵循现有运营确认流程；管理 API 不自动发帖。

## 5. 示例内容与生产内容分离

- mock 里的节目、时长、文字稿、输入样例都是演示数据。
- 不使用示例 transcript 冒充读过用户粘贴的帖子。
- 正式上线前移除演示状态按钮和 preview 标记，但只有在真实数据已接入后才能移除。
- 对外界面、音频、文字稿继续按最后明确的英文范围实现；本次不恢复中文切换。

## 6. 本次删除或替代

旧文案中的 My page、用户历史页、About 独立页、FAQ 大模块、主页长篇主持人介绍、多个重复 CTA 不再属于当前站点结构。主持人和产品解释可以保留在 X 主页或运营文档中。
