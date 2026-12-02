import type { Speaker } from "@/lib/types"

export interface SpeechRequest {
  text: string
  speaker: Speaker
  mock: boolean
}

export interface TtsProvider {
  id: "openai" | "qwen" | "minimax" | "mock"
  synthesize(request: SpeechRequest): Promise<Buffer>
}
