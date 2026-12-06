import { t, type Locale } from '../../../shared/i18n'

export const cardCounterLabel = (locale: Locale, key: string, count: number): string => {
  const labelKey = `ui.cardCounters.${key}`
  const label = t(locale, labelKey, { count })
  return label === labelKey ? t(locale, 'ui.cardCounters.default', { count }) : label
}
