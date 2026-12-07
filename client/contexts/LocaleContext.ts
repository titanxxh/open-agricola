import { createContext, useContext } from 'react'
import type { Locale } from '../../shared/i18n'

export type LocaleContextValue = {
  locale: Locale
  setLocale: (l: Locale) => void
  t: (key: string, params?: Record<string, string | number>) => string
}

export const LocaleContext = createContext<LocaleContextValue | null>(null)

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useLocale must be used within LocaleProvider')
  return ctx
}

export function useCurrentLocale(): Locale {
  return useContext(LocaleContext)?.locale ?? 'zh'
}
