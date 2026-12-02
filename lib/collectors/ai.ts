const AI_RE =
  /\b(ai|a\.i\.?|gpt|llms?|openai|anthropic|claude|gemini|deepseek|qwen|mistral|llama|chatbot|agentic|agents?|neural|transformer)\b|gemma|open[- ]weights?|machine learning|人工智能|大模型|智能体/i

export function isAiRelated(title: string, text = "", url = ""): boolean {
  return AI_RE.test(`${title}\n${text}\n${url}`)
}

export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.hash = ""
    const host = parsed.hostname.replace(/^www\./, "")
    const path = parsed.pathname.replace(/\/$/, "")
    return `${parsed.protocol}//${host}${path}${parsed.search}`
  } catch {
    return url.trim().toLowerCase()
  }
}
