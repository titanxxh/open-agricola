import { defaultClassicDeckIds } from '../contract/card-edition'
import { classicCardDefinitions } from './classic-catalog.generated.ts'
import { cardAllowedForPlayerCount } from './player-count-filter'

export type ClassicCardDefinition = (typeof classicCardDefinitions)[number]

type ClassicCatalog = {
  definitions: readonly ClassicCardDefinition[]
  byId: ReadonlyMap<string, ClassicCardDefinition>
}

const indexCatalog = (definitions: readonly ClassicCardDefinition[]): ClassicCatalog => ({
  definitions,
  byId: new Map(definitions.map(card => [card.id, card])),
})

const generatedCatalog = indexCatalog(classicCardDefinitions)
let activeCatalog = generatedCatalog

export const withClassicCardDefinitions = <T>(definitions: readonly ClassicCardDefinition[], run: () => T): T => {
  const previous = activeCatalog
  activeCatalog = indexCatalog(definitions)
  const restore = () => { activeCatalog = previous }
  let result: T
  try {
    result = run()
  } catch (error) {
    restore()
    throw error
  }
  if (result instanceof Promise) return result.finally(restore) as T
  restore()
  return result
}

export const getClassicCardDefinition = (id: string): ClassicCardDefinition | undefined => activeCatalog.byId.get(id)

const kindOf = (card: ClassicCardDefinition): 'occupation' | 'minor' =>
  card.kind === 'playerAction'
    ? card.playerActionCardType === 'occupation' ? 'occupation' : 'minor'
    : card.kind

export const getClassicCardKind = (id: string): 'occupation' | 'minor' | undefined => {
  const card = activeCatalog.byId.get(id)
  return card ? kindOf(card) : undefined
}

export const getClassicMinorImprovement = (id: string): ClassicCardDefinition | undefined =>
  getClassicCardKind(id) === 'minor' ? activeCatalog.byId.get(id) : undefined

export const getClassicOccupation = (id: string): ClassicCardDefinition | undefined =>
  getClassicCardKind(id) === 'occupation' ? activeCatalog.byId.get(id) : undefined

export const getClassicCardsByDeckNumber = (deck: string, number: number): readonly ClassicCardDefinition[] =>
  activeCatalog.definitions.filter(card => card.deck === deck && card.number === number)

export const getSelectableClassicDeckIds = (): string[] =>
  [...new Set(activeCatalog.definitions.map(card => card.deck))].sort()

export const getDefaultClassicDeckIds = (): string[] => defaultClassicDeckIds(getSelectableClassicDeckIds())

export const normalizeClassicDeckIds = (raw: unknown): string[] => {
  const selectable = new Set(getSelectableClassicDeckIds())
  const chosen = Array.isArray(raw)
    ? raw
      .filter((deck): deck is string => typeof deck === 'string')
      .map(deck => deck.trim().toUpperCase())
      .filter(deck => selectable.has(deck))
    : []
  return chosen.length > 0 ? [...new Set(chosen)] : getDefaultClassicDeckIds()
}

export const getEligibleClassicCardIds = (
  deckIds: readonly string[],
  playerCount: number,
): { occupation: string[]; minor: string[] } => {
  const decks = new Set(deckIds)
  const eligible = activeCatalog.definitions.filter(card =>
    decks.has(card.deck) && card.implemented !== false && cardAllowedForPlayerCount(card.players, playerCount))
  return {
    occupation: eligible.filter(card => kindOf(card) === 'occupation').map(card => card.id),
    minor: eligible.filter(card => kindOf(card) === 'minor').map(card => card.id),
  }
}
