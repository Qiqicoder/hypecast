import type { StoryCard } from "@/lib/types"

const collectedAt = "2026-12-02T12:00:00.000Z"

/**
 * Editorial stand-ins used when live sources are quiet.
 * Titles and links are real public posts from the December 2026 desk.
 * Copy here is HypeCast's, written so the page is readable with no API key.
 */
export const sampleStories: StoryCard[] = [
  {
    id: "sample-gemini-4-live",
    source: "sample",
    title: "Gemini 4 Live and Gemini 4 Live Translate",
    url: "https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-live-gemini-4-live-translate/",
    discussionUrl: "https://news.ycombinator.com/item?id=50732125",
    text: "Google is shipping Gemini 4 Live and a Live Translate mode. Voice stays in the conversation instead of sitting beside a chatbot, and a session can switch languages. The open question is whether live means reliable, or just fast enough for a launch.",
    brief: {
      en: "Google is putting Gemini 4 Live and Live Translate in the same product line, so voice is the conversation instead of a demo taped to a chatbot. The claim is that a session can stay open, switch languages, and still be useful. What is unsettled is whether live means reliable, or only fast enough to impress.",
      zh: "Google 把 Gemini 4 Live 和实时翻译放进同一条产品线，语音变成对话本身，而不再是贴在聊天机器人旁边的演示。他们的说法是，一段会话可以一直开着、中途换语言，而且仍然有用。还没说清的是，live 指的是可靠，还是只是快到足够好看。",
    },
    pros: {
      en: [
        "A voice that stays in the loop is a product change, not another leaderboard screenshot.",
        "Translation inside the same session is something a traveler or a cross-border team can picture using.",
      ],
      zh: [
        "语音留在对话里，这是产品形态变了，不是又一张排行榜截图。",
        "同一次会话里翻译，出差的人和跨语言团队都想象得出来。",
      ],
    },
    cons: {
      en: [
        "Live systems fail in noise, accents, and interruptions, and those failures are easy to crop out of a launch post.",
        "A fluent voice makes a weak answer sound finished. That is a safety problem, not a polish problem.",
      ],
      zh: [
        "实时系统会在噪声、口音和打断里失败，而这些失败很容易被发布文剪掉。",
        "流畅的声音会让站不住的回答听起来像已经做完了。这是安全问题，不是润色问题。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
  {
    id: "sample-amazon-ergo",
    source: "sample",
    title: "Amazon Ergo: a fast, cost-effective open-weights model",
    url: "https://www.aboutamazon.com/amazon-ergo",
    discussionUrl: "https://news.ycombinator.com/item?id=50718402",
    text: "Amazon introduced Ergo as a fast, cost-conscious open-weights model. The interesting claim is not another name on a chart. It is that the weights themselves should be something other people can run. That only matters if the license, the eval, and the serving cost are as plain as the announcement.",
    brief: {
      en: "Amazon introduced Ergo as a fast, cheaper open-weights model. The part worth an episode is not the chart. It is a company that already runs inference at scale arguing that other people should be able to run the weights. The license, the eval, and the real serving bill still have to be as plain as the announcement.",
      zh: "Amazon 发布了 Ergo，主打更快、更省的开源权重模型。值得做成一期节目的不是排行榜，而是一家已经在大规模跑推理的公司，说别人也应该能跑这些权重。许可证、评测，还有真实的推理账单，得和公告一样明白。",
    },
    pros: {
      en: [
        "Open weights give a second team a chance to check the claim instead of renting the demo.",
        "A cost story from a company that already serves models all day is worth hearing out.",
      ],
      zh: [
        "权重开放，另一支团队才有机会自己核对，而不是租用演示。",
        "天天在提供模型服务的公司谈成本，这句话值得听完。",
      ],
    },
    cons: {
      en: [
        "Open weights are not open training data, open evals, or a license a company lawyer will sign.",
        "Speed and price in a launch post are usually the friendly slice of the workload.",
      ],
      zh: [
        "权重开放不等于训练数据开放、评测开放，也不等于公司法务会签字的许可证。",
        "发布文里的速度和价格，通常只是工作负载里好看的那一截。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
  {
    id: "sample-cellgemma",
    source: "sample",
    title: "CellGemma, a model aimed at cancer-therapy discovery",
    url: "https://deepmind.google/models/gemma/cellgemma/",
    discussionUrl: "https://news.ycombinator.com/item?id=50726701",
    text: "DeepMind's CellGemma is a model aimed at speeding the search for cancer therapies. A model that proposes a biological lead is a hypothesis generator. It is not a clinical result, and the launch grammar of a chatbot is a bad fit for the stakes.",
    brief: {
      en: "DeepMind's CellGemma points a model at the search for cancer therapies. The stakes are higher than a coding assistant, which is why the usual launch grammar is a bad fit. A model that proposes a biological lead is a hypothesis generator. It is not a result until a lab says so.",
      zh: "DeepMind 的 CellGemma 把模型指向癌症疗法的搜寻。赌注比编程助手高，所以聊天产品那套发布语法并不合适。模型提出一条生物学线索，那是在产生假设。实验室点头之前，它不是结果。",
    },
    pros: {
      en: [
        "Aiming a capable model at a real discovery bottleneck is a better use than another chatbot skin.",
        "If scientists can discard dead ends faster, that is time given back to the lab.",
      ],
      zh: [
        "把够用的模型对准真正的发现瓶颈，比再包一层聊天界面有意义。",
        "如果科学家能更快扔掉走不通的路，实验室就拿回了时间。",
      ],
    },
    cons: {
      en: [
        "Biological claims that outrun wet-lab confirmation travel farther than the correction.",
        "A research model wrapped in a product name can sound more finished than the evidence.",
      ],
      zh: [
        "跑在湿实验前面的生物学主张，传得比更正更远。",
        "研究模型套上产品名字之后，听起来会比证据更完成。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
  {
    id: "sample-bitter-lesson",
    source: "sample",
    title: "The Bitter Lesson Ate Your AI Factory",
    url: "https://zmievsa.org/posts/the-bitter-lesson-ate-your-ai-factory/",
    discussionUrl: "https://news.ycombinator.com/item?id=50727922",
    text: "The essay argues that hand-built AI stacks lose to simpler systems that scale with compute and data. It is a warning to teams spending the year on elaborate agent scaffolding. The useful version is specific: which carefully designed piece will a larger model make irrelevant, and which piece is still the product.",
    brief: {
      en: "The Bitter Lesson Ate Your AI Factory argues that elaborate, hand-built AI stacks lose to simpler systems that scale. It is aimed at teams spending the year on agent scaffolding. The useful reading is specific: which of your carefully designed pieces will the next model make irrelevant, and which pieces are still the product a person touches.",
      zh: "《The Bitter Lesson Ate Your AI Factory》认为，精心手搭的 AI 流水线会输给更简单、能随算力和数据放大的系统。它是说给这一年都在搭智能体脚手架的团队听的。有用的读法要具体：你精心设计的哪一块，下一个模型会让它变得多余，哪一块仍然是人会摸到的产品。",
    },
    pros: {
      en: [
        "It pushes back on the instinct to industrialize a workflow the next model may swallow.",
        "Teams can use it as a filter: keep what users touch, suspect what only exists to babysit the model.",
      ],
      zh: [
        "它挡住了一种冲动：把下一个模型可能吞掉的流程，先做成一条产线。",
        "团队可以拿它当滤镜。留下用户会摸到的部分，怀疑那些只为看管模型而存在的部分。",
      ],
    },
    cons: {
      en: [
        "Scale wins can become an excuse to skip evaluation, or to ignore domains where the data is scarce or wrong.",
        "A sharp essay is a lens, not a measurement of anyone's actual factory.",
      ],
      zh: [
        "「规模会赢」会变成跳过评测的借口，也会忽略数据又少又错的领域。",
        "一篇锋利的文章是透镜，不是对任何一家工厂的测量。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
  {
    id: "sample-org-design",
    source: "sample",
    title: "AI adoption is an org-design problem",
    url: "https://cottageindustry.ai/p/ai-adoption-is-an-org-design-problem",
    discussionUrl: "https://news.ycombinator.com/item?id=50733215",
    text: "The essay says the bottleneck is not the model. It is who is allowed to change a process, who owns the failure, and whether the team is measured on demos or on the work after the demo.",
    brief: {
      en: "AI Adoption Is an Org Design Problem says the bottleneck is rarely the model. It is who may change a process, who owns the failure, and whether the team is scored on the demo or on the work after the demo. The framing is less glamorous than a new agent framework, and it is more often true.",
      zh: "《AI Adoption Is an Org Design Problem》说，卡住的很少是模型。卡住的是谁可以改流程、失败归谁，以及团队是按演示打分，还是按演示之后的工作打分。这套说法没有新的智能体框架光鲜，却更经常是真的。",
    },
    pros: {
      en: [
        "It gives operators a lever they control, instead of another tool to buy.",
        "It explains why the same software produces opposite results in two companies.",
      ],
      zh: [
        "它给做事的人一个自己握得住的杠杆，而不是又一件要买的工具。",
        "它解释了为什么同一套软件，在两家公司里结果相反。",
      ],
    },
    cons: {
      en: [
        "Org-design essays can stall on the diagnosis and never name the meeting, the metric, or the role that has to change.",
        "Blaming the org can also hide a tool that simply does not work yet.",
      ],
      zh: [
        "组织设计的文章容易停在诊断上，始终不说出要改的是哪场会、哪个指标、哪个角色。",
        "怪组织，也可能是在掩盖一个其实还不能用的工具。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
  {
    id: "sample-artists-meta",
    source: "sample",
    title: "Artists are leaving Instagram over AI training fears",
    url: "https://www.cnn.com/2026/11/26/tech/artists-meta-ai-slop-instagram-facebook",
    discussionUrl: "https://news.ycombinator.com/item?id=50733442",
    text: "Artists are leaving Instagram and Facebook because they expect their work to train the next round of generative models, and because the feeds are filling with synthetic images. The story is about consent and about a platform becoming a worse place to be seen.",
    brief: {
      en: "Artists are leaving Instagram and Facebook because they expect their work to be scraped into the next round of models, and because the feeds are filling with synthetic images. The story is about consent, and about a place to be seen getting worse. Both can be true even if nobody agrees on the remedy.",
      zh: "有艺术家离开 Instagram 和 Facebook，因为他们预计自己的作品会被卷进下一轮模型，也因为信息流里合成图片越来越多。这件事同时关于同意，以及一个用来被看见的地方变差了。两件事可以同时为真，即使没人同意该怎么补。",
    },
    pros: {
      en: [
        "It puts the people whose work trains the models back in the frame.",
        "A platform that trains on its users and then competes with them has a trust problem a new feature will not patch.",
      ],
      zh: [
        "它把作品被拿去训练模型的人，重新放回画面里。",
        "平台用用户来训练，再回头和用户竞争，这个信任问题不是一个新功能能补上的。",
      ],
    },
    cons: {
      en: [
        "Leaving the network is not available to everyone who depends on it for work. The cost is uneven.",
        "Calling the flood slop names a real problem and also flattens people who use these tools on purpose.",
      ],
      zh: [
        "离开这个网络，并不是每个靠它吃饭的人都做得到。代价并不均匀。",
        "用「垃圾内容」称呼这股洪水，说中了问题，也抹平了那些有意使用这些工具的人。",
      ],
    },
    collectedAt,
    briefSource: "editorial",
  },
]

export const studioSample = sampleStories[0]!
