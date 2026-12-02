import { llmProvider, openaiBaseUrl, scriptModel } from "@/lib/config"
import type { Language, Script } from "@/lib/types"
import { buildMockScript } from "@/lib/script/mock"
import { parseScript } from "@/lib/script/parse"
import { generateGeminiScript } from "@/lib/script/gemini"
import { citeAddendum, systemPrompt, userPrompt } from "@/lib/script/prompts"

export interface ScriptSource {
  id: string
  url: string
  author: string
  text: string
}

export async function generateScript(input: {
  title: string
  text: string
  language: Language
  url?: string
  mock: boolean
  sources?: ScriptSource[]
}): Promise<Script> {
  if (input.mock) return buildMockScript(input)
  if (llmProvider() === "gemini") return generateGeminiScript(input)
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not set.")
  }
  const first = await complete(input, null)
  try {
    return parseScript(first, input.language)
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The script was invalid."
    const second = await complete(input, reason)
    return parseScript(second, input.language)
  }
}

async function complete(
  input: {
    title: string
    text: string
    language: Language
    url?: string
    sources?: ScriptSource[]
  },
  retryReason: string | null,
): Promise<string> {
  const response = await fetch(`${openaiBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: scriptModel(),
      temperature: 0.7,
      max_tokens: 4096,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: systemPrompt(input.language) + citeAddendum((input.sources ?? []).map((source) => source.id)),
        },
        {
          role: "user",
          content: retryReason
            ? `${userPrompt(input)}\n\nYour previous reply could not be used: ${retryReason}\nReturn only the JSON object.`
            : userPrompt(input),
        },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 280)
    throw new Error(`OpenAI script request failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content
  if (!content) throw new Error("The model returned an empty script.")
  return content
}
