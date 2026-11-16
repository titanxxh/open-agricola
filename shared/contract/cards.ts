// Pure card-related types. Sourced from S6a split of shared/cards/types.ts.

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
  /**
   * Multi-window form. Empty array (or omitted) means the exchange is only
   * invocable via listener-triggered `tradeIds` (e.g. E53 BoarSpear, which
   * lives outside any visible cookery window).
   */
  triggers?: ExchangeWindow[]
  /**
   * Optional side-effect dispatched via `applyTradeSideEffect` after the
   * exchange resources are applied. `{ type: 'bonusVp', amount }` adds
   * `amount * times` to `cardStates[sourceId].counters.bonusVp`, the same
   * Card Bonus VP counter the `bonus-vp` leaf writes.
   */
  sideEffect?: TradeSideEffect
}

export type CardPrerequisites = {
  min?: number
  max?: number
}

export type CardDefinition = {
  id: string
  name: string
  deck: string
  number: number
  category?: string
  desc: string[]
  rules?: string[]
  playerActionCardType?: PlayerActionCardType
  cost?: PaymentResourceMap | ComplexCost
  altCosts?: PaymentResourceMap[]
  vp?: number
  prerequisite?: string
  maxRound?: number
  isCookery?: boolean
  isBaking?: boolean
  returnCards?: string[]
  occupationPrerequisites?: CardPrerequisites
  improvementPrerequisites?: CardPrerequisites
  players?: string
  passing?: boolean
  /**
   * The played card leaves play by its own text whatever happens, as
   * `M102_SavingsDeposit` passes itself on at each Harvest. Such a card cannot
   * become a Pledged Improvement (ADR 0058).
   */
  passesOnFromPlay?: boolean
  exchanges?: CardExchange[]
  implemented?: boolean
  evenMoreSet?: boolean
  extraVp?: boolean
  providesField?: boolean
  providesOccupation?: boolean
  /**
   * The reference `$this->field = true`: marks the card itself as a field. C80 Rocky
   * Terrain triggers off `Improvement` / `Occupation` events whose played
   * card has `isField === true` (treated as plowing a field). Cards that
   * also act as a literal sowable field (B68/C70/E68/E69/E70/E72) carry
   * `isField: true` plus `onComputeSowableFields` / `onSowExtraField` /
   * `onHarvestFieldPhase` effects; field-only occupations (B113/B141)
   * carry `isField: true` purely as metadata.
   */
  isField?: boolean
  fireplaceIdentity?: boolean
  cookingHearthIdentity?: boolean
  ovenIdentity?: boolean
  firewoodBuildTrigger?: boolean
  joineryIdentity?: boolean
  potteryIdentity?: boolean
  wellIdentity?: boolean
  preventsHandDiscard?: boolean
  forbidsHarvestFieldPhaseSkip?: boolean
  animalHolder?: boolean
  blocksHouseAnimalZones?: boolean
  blocksRenovation?: boolean
  waresSalesmanGains?: readonly Partial<Resource>[]
  mustBePlayedViaMinorAction?: boolean
  requiresFarmersOfTheMoor?: boolean
  heatingRoomDiscount?: number
  heatingFuelCap?: number
  heatingWoodToFuelDiscount?: number
  moorSpecialActionBonuses?: readonly {
    actionId: 'cut-peat' | 'fell-trees'
    resource: keyof Resource
    amount: number
    horseAmount?: number
  }[]
  /**
   * The reference `isBuyable` actionType gate ('Major' / 'MajorOrMinor'): A10 Wooden
   * Shed enforces "this card can only be played via a Major Improvement
   * action". When set, the minor cannot be bought through the
   * `minor-improvement` action space (only via `improvement-any` / direct
   * card-effect plays).
   */
  mustBePlayedViaMajorImprovementAction?: boolean
  enablesPalisades?: boolean
  palisadeTargetFarmPolicy?: 'own'
  alsoCountsAs?: CardType[]
  /**
   * The reference `$this->field = true` + `getFieldDetails`. Declarative card-field config.
   * When set, `shared/cards/helpers/card-field.ts` derives sow / harvest / isDoable
   * behavior automatically (see docs/architecture/cards.md → Card Fields).
   * `allowedCrops` mirrors the reference constraints (`null` = all 4 crops);
   * `capacity` is the number of independent stacks the card can hold.
   * Side-effects (e.g. E68 last-wood bonus) are wired via `makeCardFieldImpl`'s
   * `onReap` callback, not via this metadata.
   */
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
