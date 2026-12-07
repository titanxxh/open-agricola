import { getLanguageManifest } from '../../services/language-pack'
import { getLoadedLocales } from '../../../shared/i18n'
import type { LlmConfig } from '../../services/llm'

export type CardLocaleContent = {
  name: string
  desc: string[]
  rules?: string[]
  prerequisite?: string
}

export type CardLocales = Record<string, CardLocaleContent>

export const supportedLanguages = () => getLanguageManifest()?.languages.map(language => language.id) ?? getLoadedLocales()

export function isLocaleEntryComplete(entry: CardLocaleContent | undefined): boolean {
  if (!entry) return false
  if (typeof entry.name !== 'string' || entry.name.trim().length === 0) return false
  if (!Array.isArray(entry.desc)) return false
  return entry.desc.some((line) => typeof line === 'string' && line.trim().length > 0)
}

export function getMissingLanguages(
  currentLang: string,
  locales: CardLocales,
): string[] {
  return supportedLanguages().filter(
    (lang) => lang !== currentLang && !isLocaleEntryComplete(locales[lang]),
  )
}

export type AutoTranslationPlan =
  | { kind: 'idle' }
  | { kind: 'missingConfig' }
  | { kind: 'translate'; missing: string[]; config: LlmConfig }

export function planAutoTranslation(
  currentContent: CardLocaleContent,
  currentLang: string,
  locales: CardLocales,
  config: LlmConfig | null,
): AutoTranslationPlan {
  if (!isLocaleEntryComplete(currentContent)) return { kind: 'idle' }
  const missing = getMissingLanguages(currentLang, locales)
  if (missing.length === 0) return { kind: 'idle' }
  if (!config) return { kind: 'missingConfig' }
  return { kind: 'translate', missing, config }
}
