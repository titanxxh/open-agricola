import type { Capabilities, ModelDef, ProviderDef, ProviderId } from './types'
import { geminiProvider } from './providers/gemini'
import { openrouterProvider } from './providers/openrouter'
import { deepseekProvider } from './providers/deepseek'
import { aihubmixProvider } from './providers/aihubmix'

export const PROVIDERS: Partial<Record<ProviderId, ProviderDef>> = {
  gemini: geminiProvider,
  openrouter: openrouterProvider,
  deepseek: deepseekProvider,
  aihubmix: aihubmixProvider,
}

export function getProvider(id: ProviderId): ProviderDef {
  const def = PROVIDERS[id]
  if (!def) throw new Error(`Unknown LLM provider: ${id}`)
  return def
}

export function listProviders(): ProviderDef[] {
  return Object.values(PROVIDERS)
}

export function listModelsFor(
  provider: ProviderDef,
  cap: keyof Capabilities,
): ReadonlyArray<ModelDef> {
  return provider.models.filter(m => {
    const tag = m.capabilities ?? {}
    return tag[cap] ?? provider.capabilities[cap]
  })
}

export function defaultModelFor(
  provider: ProviderDef,
  cap: keyof Capabilities,
): string | null {
  const matches = listModelsFor(provider, cap)
  if (matches.length === 0) return null
  const def = matches.find(m => m.id === provider.defaultModel)
  return (def ?? matches[0]).id
}
