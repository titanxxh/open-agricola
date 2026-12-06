import type { EncyclopediaTextField, EncyclopediaTextStatus } from '../../../shared/contract/card-encyclopedia'
import { t, type Locale } from '../../../shared/i18n'
import { resolveEncyclopediaText } from '../../../shared/projections/card-encyclopedia-text'
import { normalizeClassicCardTextIcons } from '../../../shared/projections/card-text-icons'
import type { EncyclopediaItem } from './encyclopedia-item'

export type EncyclopediaFieldText = Readonly<{
  text: string
  status: EncyclopediaTextStatus
}>

export const encyclopediaFieldText = (
  { entry, document }: EncyclopediaItem,
  field: EncyclopediaTextField,
  locale: Locale,
): EncyclopediaFieldText | undefined => {
  const parts = entry.text[field]
  if (!parts) return undefined
  const status = document.locales[locale]?.[field]?.status ?? 'localized'
  if (status === 'missing') return { text: '', status }
  const text = resolveEncyclopediaText(parts, (key, params) => t(locale, key, params))
  return { text: entry.group === 'classic' ? normalizeClassicCardTextIcons(text) : text, status }
}
