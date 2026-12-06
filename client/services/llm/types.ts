export type ProviderId =
  | 'gemini'
  | 'openrouter'
  | 'deepseek'
  | 'aihubmix'

export type LlmConfig = {
  provider: ProviderId
  apiKey: string
  model: string
  baseUrl?: string
}

export type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

export type ReferenceImage = {
  data: string
  mimeType: string
}

export type Capabilities = { chat: boolean; image: boolean }

export type ModelDef = {
  id: string
  label: string
  labelKey?: string
  capabilities?: Partial<Capabilities>
}

export type ProviderDef = {
  id: ProviderId
  label: string
  baseUrl?: string
  defaultModel: string
  models: ReadonlyArray<ModelDef>
  apiKeyHint: string
  apiKeyHelpUrl?: string
  capabilities: Capabilities
  maxOutputTokens?: number

  generateImage?: (
    prompt: string,
    config: LlmConfig,
    referenceImages?: ReferenceImage[],
  ) => Promise<string | null>
}
