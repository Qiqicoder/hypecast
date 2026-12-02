import {
  geminiScriptFallbackModel,
  geminiScriptModel,
  hasGeminiKey,
} from "@/lib/config"
import type { Language, Script } from "@/lib/types"
import { parseScript } from "@/lib/script/parse"
import { citeAddendum, systemPrompt, userPrompt } from "@/lib/script/prompts"
import type { ScriptSource } from "@/lib/script/generate"

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"

export async function generateGeminiScript(
  input: {
    title: string
    text: string
    language: Language
    url?: string
    sources?: ScriptSource[]
  },
  fetchImpl: FetchLike = fetch,
): Promise<Script> {
  if (!hasGeminiKey()) throw new Error("GEMINI_API_KEY is not set.")
  const first = await complete(input, null, geminiScriptModel(), fetchImpl)
  try {
    return parseScript(first, input.language)
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The script was invalid."
    const second = await complete(input, reason, geminiScriptModel(), fetchImpl)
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
  model: string,
  fetchImpl: FetchLike,
): Promise<string> {
  try {
    return await requestModel(input, retryReason, model, fetchImpl)
  } catch (error) {
    if (model !== geminiScriptFallbackModel() && isModelMissing(error)) {
      return requestModel(input, retryReason, geminiScriptFallbackModel(), fetchImpl)
    }
    throw error
  }
}

async function requestModel(
  input: {
    title: string
    text: string
    language: Language
    url?: string
    sources?: ScriptSource[]
  },
  retryReason: string | null,
  model: string,
  fetchImpl: FetchLike,
): Promise<string> {
  const user = retryReason
    ? `${userPrompt(input)}\n\nYour previous reply could not be used: ${retryReason}\nReturn only the JSON object.`
    : userPrompt(input)
  const response = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt(input.language) + citeAddendum((input.sources ?? []).map((source) => source.id)) }],
      },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
  })
  if (response.status === 429) throw await rateLimitError(response)
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 280)
    throw new Error(`Gemini script request failed (${response.status}). ${detail}`)
  }
  const payload = (await response.json()) as GeminiResponse
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim()
  if (!text) throw new Error("Gemini returned an empty script.")
  return text
}

function isModelMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ""
  return /\(404\)|\(400\)/.test(message) && /not found|not supported|unknown model|invalid model/i.test(message)
}

export async function rateLimitError(response: Response): Promise<Error> {
  const detail = (await response.text()).slice(0, 180)
  return new Error(
    `Gemini rate limit (429). The free tier allows about 10 requests a day. Wait and try again later. ${detail}`.trim(),
  )
}

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
}
