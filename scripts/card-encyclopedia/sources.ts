import { catalogCardDefinitions } from '../../shared/cards/catalog.generated'
import { classicCardDefinitions } from '../../shared/cards/classic-catalog.generated'
import { majorCardDefinitionsList } from '../../shared/cards/major/generated'
import { sixPlayerDuplicateMajorImprovementIds, standardMajorImprovementIds } from '../../shared/cards/major/supply'
import type { MajorCardDisplay } from '../../shared/cards/major/types'
import { CLASSIC_EDITION_ENABLED } from '../../shared/contract/card-edition'
import { FGH_DECKS_ENABLED, isFghDeck } from '../../shared/contract/fgh-decks'
import type { CardDefinition } from '../../shared/contract/cards'
import { moorSpecialActionCardDefinitions } from '../../shared/moor/special-action-cards'
import { moorStartCards, type MoorStartCardDefinition } from '../../shared/moor/start-cards'
import { parentCards, type ParentCardDefinition } from '../../shared/parents'
import { SCAN_CARDS, type ScanCard } from '../../shared/scan-cards'
import { seasonIds, type SeasonId } from '../../shared/seasons/types'

export type OrdinaryCardSource = CardDefinition & { kind: 'minor' | 'occupation' | 'playerAction' }
export type MajorCardSource = MajorCardDisplay & { kind: 'major' }
export type MoorSpecialActionCardSource = (typeof moorSpecialActionCardDefinitions)[number]

export type EncyclopediaSources = {
  readonly ordinaryCards: readonly OrdinaryCardSource[]
  readonly classicCards: readonly OrdinaryCardSource[]
  readonly majorCards: readonly MajorCardSource[]
  readonly baseMajorIds: readonly string[]
  readonly fiveSixMajorIds: readonly string[]
  readonly parentCards: readonly ParentCardDefinition[]
  readonly moorSpecialActionCards: readonly MoorSpecialActionCardSource[]
  readonly moorStartCards: readonly MoorStartCardDefinition[]
  readonly seasons: readonly SeasonId[]
  readonly scanCards: readonly ScanCard[]
}

export const loadEncyclopediaSources = (
  classicEditionEnabled = CLASSIC_EDITION_ENABLED,
  fghDecksEnabled = FGH_DECKS_ENABLED,
): EncyclopediaSources => ({
  ordinaryCards: catalogCardDefinitions.filter(card => !card.requiresIrrigation && (fghDecksEnabled || !isFghDeck(card.deck))),
  classicCards: classicEditionEnabled ? classicCardDefinitions : [],
  majorCards: majorCardDefinitionsList.filter(card => !card.requiresIrrigation),
  baseMajorIds: standardMajorImprovementIds,
  fiveSixMajorIds: sixPlayerDuplicateMajorImprovementIds,
  parentCards,
  moorSpecialActionCards: moorSpecialActionCardDefinitions,
  moorStartCards,
  seasons: seasonIds,
  scanCards: SCAN_CARDS,
})
