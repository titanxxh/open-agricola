import type { FieldCrop } from './field-crops'
import type { CardResourceStats, CropStack, FutureMeepleResourceMap, Resource, ScoreCategoryKey, SupplyTokenKey } from './types'
import type { AnimalKey } from './animals'

export type FieldTileRules = { dryTilesSowable: boolean; wateredTilesStandAlone: boolean }

export type CardRuleContributions = {
  reservedSupply?: Partial<Record<SupplyTokenKey, number>>
  freeFencesPerBuildAction?: number
  fallbackFenceSupply?: { counterKey: string; count: number }
  unusedSpaceReduction?: number
  farmerScoreAdjustment?: number
  negativeScoreCategories?: readonly ScoreCategoryKey[]
  scoringAnimals?: Partial<Record<AnimalKey, number>>
  workshopScoringMaterials?: Partial<Pick<Resource, 'wood' | 'clay' | 'reed'>>
  heldAnimals?: Partial<Record<AnimalKey, number>>
  heldCrops?: Partial<Record<'grain' | 'vegetable', number>>
  farmyardFieldCrops?: FieldCrop[]
  futureRoundFoodBonus?: number
  fullTreeWood?: number
  harvestFruitPerFullTree?: number
  cropsSownLikeVegetable?: FieldCrop[]
  fieldTileRules?: Partial<FieldTileRules>
}

export type CardInfoboxPart = { text: string } | { playerId: string }

export type PublicCardMarker = {
  id: string
  label: string
  labelKey?: string
  sourceCardId: string
  score?: number
  sourcePlayerId?: string
}

export type BoardMarkerAnchor =
  | { kind: 'betweenSpaces'; spaceIds: [string, string] }
  | { kind: 'harvest'; round: number }

export type BoardMarker = {
  anchor: BoardMarkerAnchor
  resources: FutureMeepleResourceMap
}

export type CardStatePresentation = {
  infobox?: string
  infoboxParts?: CardInfoboxPart[]
  counters?: Record<string, number>
  stack?: string[]
  resourceStats?: CardResourceStats
  resourceGroups?: Partial<Resource>[]
  cropLayers?: { stack: CropStack; slotIndex?: number; top?: boolean }[]
  farmyardCrops?: { row: number; col: number; stacks: CropStack[]; food?: number }[]
  animalMarkers?: { animal: AnimalKey; count: number; pose?: 'lying' }[]
  heldWorkerId?: string
  reservedActionSpaces?: string[]
  actionSpaceAttachments?: { spaceId: string; resources: Partial<Resource> }[]
  boardMarkers?: BoardMarker[]
  farmTerrainMarkers?: { row: number; col: number; kind: string; workerId?: string }[]
  publicCardMarkers?: PublicCardMarker[]
  completedTier?: 1 | 2 | 3
  pledge?: { sourceCardId: string }
}

export type CardPresentationDeclaration = {
  counters?: readonly string[]
  stack?: boolean
  cardFields?: boolean
  farmyardFields?: boolean
  heldWorker?: boolean
  reservedActionSpaces?: boolean
  actionSpaceAttachments?: boolean
  boardMarkers?: boolean
  farmTerrainMarkers?: boolean
  publicCardMarkers?: boolean
}
