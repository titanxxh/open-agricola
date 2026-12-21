import type { EncyclopediaItem } from '../../client/app/encyclopedia/encyclopedia-item'
import { EMPTY_ENCYCLOPEDIA_FILTERS, filterEncyclopedia, type EncyclopediaFilters } from '../../client/app/encyclopedia/encyclopedia-filters'
import { queryEncyclopedia } from '../../client/app/encyclopedia/encyclopedia-query'
import { buildEncyclopediaEntries } from '../../scripts/card-encyclopedia/catalog'
import { buildSearchDocuments, loadEncyclopediaLanguages } from '../../scripts/card-encyclopedia/search'
import { loadEncyclopediaSources } from '../../scripts/card-encyclopedia/sources'
import { CLASSIC_EDITION_ENABLED } from '../../shared/contract/card-edition'
import { FGH_DECKS_ENABLED, fghDeckIds } from '../../shared/contract/fgh-decks'

const switchedGroups: ReadonlySet<string> = new Set([
  ...(CLASSIC_EDITION_ENABLED ? ['classic'] : []),
  ...(FGH_DECKS_ENABLED ? fghDeckIds : []),
])

let items: readonly EncyclopediaItem[] | undefined

const catalogItems = (): readonly EncyclopediaItem[] => {
  if (items) return items
  const entries = buildEncyclopediaEntries(loadEncyclopediaSources())
  const documents = buildSearchDocuments(entries, loadEncyclopediaLanguages())
  items = entries.flatMap((entry, index) => documents[index] ? [{ entry, document: documents[index] }] : [])
  return items
}

const galleryName = ({ entry, document }: EncyclopediaItem, locale: 'en' | 'zh') => {
  const name = document.locales[locale]?.name?.text
  if (!name) throw new Error(`Missing ${locale} name for ${entry.sourceId}`)
  return locale === 'en' ? `View ${name}` : `查看 ${name}`
}

export const switchedGroupResults = (filters: Partial<EncyclopediaFilters>): string[] =>
  filterEncyclopedia(
    catalogItems().filter(item => switchedGroups.has(item.entry.group)),
    { ...EMPTY_ENCYCLOPEDIA_FILTERS, ...filters },
  ).map(item => galleryName(item, 'en'))

export const searchResultNames = (query: string, locale: 'en' | 'zh'): string[] =>
  queryEncyclopedia(catalogItems(), query).map(item => galleryName(item, locale))
