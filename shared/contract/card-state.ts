import type { FieldCrop } from './field-crops'
import type { CardResourceStats, CropStack, Resource, SupplyTokenKey } from './types'
import type { AnimalKey } from './animals'

/** Derived rule facts. Storage and interpretation belong to the contributing Card Source. */
export type CardRuleContributions = {
  reservedSupply?: Partial<Record<SupplyTokenKey, number>>
  /**
   * Fences held on the card that an own fence build takes, free, once the ordinary supply runs out.
   * `count` is the card's whole stock under `counterKey`; fences already reserved from it this build are excluded by the action.
   */
  fallbackFenceSupply?: { counterKey: string; count: number }
  unusedSpaceReduction?: number
  farmerScoreAdjustment?: number
  scoringAnimals?: Partial<Record<AnimalKey, number>>
  /** Animals kept on the card, off the farm and out of the supply: only scoring counts them, as the owner's animals. */
  heldAnimals?: Partial<Record<AnimalKey, number>>
  /** Extra goods the owner may sow on ordinary farmyard fields, as if they were grain. */
  farmyardFieldCrops?: FieldCrop[]
}

/** One piece of a card's public text: literal text, or a player whose name each viewer fills in. */
export type CardInfoboxPart = { text: string } | { playerId: string }

export type PublicCardMarker = {
  id: string
  label: string
  labelKey?: string
  sourceCardId: string
  score?: number
  sourcePlayerId?: string
}

/** Public display facts derived by the owning source. The map key carries source identity. */
export type CardStatePresentation = {
  infobox?: string
  /** Text that names players; shown only without `infobox`. */
  infoboxParts?: CardInfoboxPart[]
  counters?: Record<string, number>
  stack?: string[]
  resourceStats?: CardResourceStats
  resourceGroups?: Partial<Resource>[]
  cropLayers?: { stack: CropStack; slotIndex?: number; top?: boolean }[]
  /** Crops a card holds on farmyard spaces, bottom stack first, drawn on those spaces. */
  farmyardCrops?: { row: number; col: number; stacks: CropStack[] }[]
  animalMarkers?: { animal: AnimalKey; count: number; pose?: 'lying' }[]
  heldWorkerId?: string
  reservedActionSpaces?: string[]
  actionSpaceAttachments?: { spaceId: string; resources: Partial<Resource> }[]
  farmTerrainMarkers?: { row: number; col: number; kind: string; workerId?: string }[]
  publicCardMarkers?: PublicCardMarker[]
  completedTier?: 1 | 2 | 3
  /** Present on a Pledged Improvement; added by the platform, not by card declarations. */
  pledge?: { sourceCardId: string }
}

/** Source-owned opt-ins to established display adapters. Internal keys are never enumerated. */
export type CardPresentationDeclaration = {
  counters?: readonly string[]
  stack?: boolean
  cardFields?: boolean
  farmyardFields?: boolean
  heldWorker?: boolean
  reservedActionSpaces?: boolean
  actionSpaceAttachments?: boolean
  farmTerrainMarkers?: boolean
  publicCardMarkers?: boolean
}
