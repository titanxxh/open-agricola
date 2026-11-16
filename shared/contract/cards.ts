import type { FieldCrop } from './field-crops'
import type { Resource, PaymentResourceMap, TradeSideEffect, ComplexCost, InteractionRequest } from './types'

export type CardType = 'major' | 'minor' | 'occupation'
export type PlayerActionCardType = Extract<CardType, 'minor' | 'occupation'>

export type ExchangeWindow = 'anytime' | 'harvest' | 'bake-bread'

export type CardExchange = {
  from: Partial<Resource>
  to: Partial<Resource>
  fromFarmyard?: boolean
  blockedAnytimeInteractionKinds?: InteractionRequest['kind'][]
  max?: number
  sourceId?: string
  triggers?: ExchangeWindow[]
  sideEffect?: TradeSideEffect
}

export type CardPrerequisites = {
  min?: number
  max?: number
}

export const CARD_CATEGORIES = [
  'ACTIONS_BOOSTER',
  'LIVESTOCK_PROVIDER',
  'BUILDING_RESOURCE_PROVIDER',
  'FARM_PLANNER',
  'CROP_PROVIDER',
  'FOOD_PROVIDER',
  'GOODS_PROVIDER',
  'POINTS_PROVIDER',
] as const

export type CardCategory = typeof CARD_CATEGORIES[number]

export type CardDefinition = {
  id: string
  name: string
  deck: string
  number: number
  category?: CardCategory
  desc: string[]
  rules?: string[]
  playerActionCardType?: PlayerActionCardType
  cost?: PaymentResourceMap | ComplexCost
  altCosts?: PaymentResourceMap[]
  vp?: number
  prerequisite?: string
  maxRound?: number
  isCookery?: boolean
  exchangesUseCookery?: boolean
  isBaking?: boolean
  returnCards?: string[]
  removesPaidCard?: boolean
  occupationPrerequisites?: CardPrerequisites
  improvementPrerequisites?: CardPrerequisites
  players?: string
  passing?: boolean
  passesOnFromPlay?: boolean
  exchanges?: CardExchange[]
  implemented?: boolean
  evenMoreSet?: boolean
  extraVp?: boolean
  providesField?: boolean
  providesOccupation?: boolean
  isField?: boolean
  standardCookery?: 'cooking-hearth'
  fireplaceIdentity?: boolean
  cookingHearthIdentity?: boolean
  ovenIdentity?: boolean
  firewoodBuildTrigger?: boolean
  joineryIdentity?: boolean
  potteryIdentity?: boolean
  basketmakerIdentity?: boolean
  replacesPotteryBonus?: boolean
  wellIdentity?: boolean
  preventsHandDiscard?: boolean
  forbidsHarvestFieldPhaseSkip?: boolean
  animalHolder?: boolean
  blocksHouseAnimalZones?: boolean
  blocksRenovation?: boolean
  waresSalesmanGains?: readonly Partial<Resource>[]
  placesFutureRoundGoods?: boolean
  mustBePlayedViaMinorAction?: boolean
  requiresFarmersOfTheMoor?: boolean
  requiresIrrigation?: boolean
  heatingRoomDiscount?: number
  heatingFuelCap?: number
  heatingWoodToFuelDiscount?: number
  moorSpecialActionBonuses?: readonly {
    actionId: 'cut-peat' | 'fell-trees'
    resource: keyof Resource
    amount: number
    horseAmount?: number
  }[]
  mustBePlayedViaMajorImprovementAction?: boolean
  enablesPalisades?: boolean
  palisadeTargetFarmPolicy?: 'own'
  alsoCountsAs?: CardType[]
  cardField?: {
    allowedCrops: readonly FieldCrop[]
    capacity: number
  }
  artUrl?: string
  locales?: Record<string, {
    name: string
    desc: string[]
    rules?: string[]
    prerequisite?: string
  }>
}
