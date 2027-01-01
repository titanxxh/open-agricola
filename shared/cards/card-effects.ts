import type { FieldCrop } from '../contract/field-crops'
import { retainedTimedRuleHook, retainedTimedTurnSkip, timedRuleSources, timedExtraTurnFlow } from './timed-rule-obligations'
import { flowCardEffectHooks, type CardEffectHook, type FlowCardEffectHook, type RoundPreparationHook, type RoundPreparationContext } from '../contract/card-effect-hooks'
import type { TimedRule } from '../contract/rule-plans'
import type { ActionHookRegistry } from '../actions/hooks'
import type { ActionFlow, FarmTilePosition, GameState, GuestPlacementScope, InteractionRequest, PaymentResourceMap, PlayerState, ProtectedObservation, Resource, ResourceKey } from '../contract/types'
import type { Pasture } from '../domain/pasture'
import type { PurchaseOutcomeRule } from '../contract/rule-plans'
import type { CardPayment } from '../contract/events'
import type { PrivateGameEvent } from '../contract/private-events'
import type { CardRuleContributions, CardStatePresentation } from '../contract/card-state'
import type { AnimalZone, PlayerScoreSummary, ScoreCategoryResult } from '../domain'
import { getCurrentSessionContext } from './session-card-context'
import { requireActiveCardRegistry } from './active-registry'
import { positionKey } from '../domain/farm'
import { getPlacementBlockedFarmyardSpaceKeys } from '../domain/farmyard-space-states'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals'

export type ExtraSowableField = {
  tile: FarmTilePosition
  allowedCrops: FieldCrop[]
  sourceCard: string
  groupKey?: string
  isField?: boolean
}

export type ExtraSowableCrop = ExtraSowableField['allowedCrops'][number]

export type SowTarget =
  | { kind: 'farmyard'; row: number; col: number }
  | { kind: 'card-field'; row: number; col: number; cardId: string; slot: number }
  | { kind: 'extra'; row: number; col: number; cardId: string; isField: boolean }

export type SowAmountContext = {
  state: GameState
  player: PlayerState
  crop: ExtraSowableCrop
  target: SowTarget
  selections: readonly { row: number; col: number; crop: ExtraSowableCrop }[]
  sourceCard?: string
  actionContext?: Record<string, unknown>
}

export type SowAmountModifier = { delta: number; optional?: boolean }

export type Meeple = {
  type: AnimalKey
}

export type BreedAnimalType = AnimalKey

export type BreedThresholdContext = {
  sourceCard: string
}

export type BreedThresholdHandler = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  ctx: BreedThresholdContext,
) => number | undefined

export type BreedableAnimalCountHandler = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  currentCount: number,
  ctx: BreedThresholdContext,
) => number | undefined

export type BreedOffspringCountHandler = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  currentCount: number,
  ctx: BreedThresholdContext & { breedableCount: number },
) => number | undefined

export type BreedingPlace = {
  zoneId: string
  water: number
  parentsNeeded?: number
  animalTypes?: readonly BreedAnimalType[]
  oneBirthFor?: string
}

export type BreedingPlacesHandler = (
  state: GameState,
  player: PlayerState,
  ctx: BreedThresholdContext,
) => readonly BreedingPlace[]

export type AnimalScoreAdjustmentHandler = (
  state: GameState,
  player: PlayerState,
  animalType: AnimalKey,
  ctx: { quantity: number; baseScore: number; categoryKey: string },
) => number | undefined

export type AnimalPaymentHandler = (
  state: GameState | undefined,
  player: PlayerState,
  animalType: AnimalKey,
  amount: number,
) => number | undefined

export type AnimalRemovedHandler = (
  state: GameState | undefined,
  player: PlayerState,
  animalType: AnimalKey,
  amount: number,
) => void

export type SharedAnimalZoneHandler = (
  owner: PlayerState,
  animalOwner: PlayerState,
  zones: AnimalZone[],
  state: GameState,
) => void | AnimalZone[]

export type PastureCapacityContext = {
  player: PlayerState
  state: GameState
  pasture: Pasture
  pastureIndex: number
}

export type PastureCapacityModifier = {
  sourceCard: string
  kind: 'replacement' | 'additive'
  appliesTo?: (ctx: PastureCapacityContext) => boolean
  apply: (capacity: number, ctx: PastureCapacityContext) => number
}

export type PaymentInfo = {
  resourcesPaid: PaymentResourceMap
  publicPayment?: CardPayment
  feeIndex?: number
  originalFeeIndex?: number
  returnedCardId?: string
}

export { flowCardEffectHooks } from '../contract/card-effect-hooks'
export type { CardEffectHook, FlowCardEffectHook } from '../contract/card-effect-hooks'

export type HandCardEffectHook = Exclude<FlowCardEffectHook, 'onBuy' | 'onEndTurn' | 'onBeforeEndGame'>

export const isHandCardEffectHook = (hook: string): hook is HandCardEffectHook =>
  hook !== 'onBuy' &&
  hook !== 'onEndTurn' &&
  hook !== 'onBeforeEndGame' &&
  flowCardEffectHooks.includes(hook as FlowCardEffectHook)

export type CardEffectField = CardEffectHook
  | 'resolveChoice'
  | 'contributeExtraTurn' | 'countExtraTurns'
  | 'computeBonusScore' | 'computeSharedPostScore' | 'computeCostedBonus'
  | 'computeResourceCommitments'
  | 'computeExtraRoomCapacity'
  | 'computeHarvestBreedOrderPriority'
  | 'computeHarvestHeatingRoomDiscount'
  | 'computeHarvestFeedingOrderPriority'
  | 'enforceReorganizeOnLastHarvest'
  | 'computeBreedThreshold' | 'computeBreedableAnimalCount' | 'computeBreedOffspringCount' | 'computeBreedingPlaces'
  | 'computeAnimalScoreAdjustment'
  | 'onComputeAnimalZones' | 'onComputeSharedAnimalZones' | 'onComputeSowableFields' | 'onSowExtraField'
  | 'modifySowAmount'
  | 'computeLockedFarmTiles'
  | 'getInvalidAnimals'
  | 'getSpecialStablePositions' | 'applySpecialStable' | 'getBuiltSpecialStables'
  | 'getRuleContributions'
  | 'returnSpecialStable'
  | 'getStatePresentation'

export { cardEffectHooks } from '../projections/card-effect-hooks'
type FlowEffectHandler = (
  state: GameState,
  player: PlayerState,
  ctx?: FlowEffectContext,
) => ActionFlow | void
export type FlowEffectContext = {
  preparedFence?: import('../contract/protocol/game').FenceSelectionPayload
  actionHooks: ActionHookRegistry | undefined
  transactionEvents?: readonly import('../contract/events').GameEvent[]
  purchaseActionCardId?: string
  triggerActionId?: string
  roundPreparation?: RoundPreparationContext
  reportProtectedObservation?: (observation: ProtectedObservation) => void
}
type FlowEffectHandlerWithContext = (
  state: GameState,
  player: PlayerState,
  ctx?: FlowEffectContext,
) => ActionFlow | void
type FlowEffectHandlerWithPayment = ((
  state: GameState,
  player: PlayerState,
  paymentInfo?: PaymentInfo,
  ctx?: FlowEffectContext,
) => ActionFlow | void) & { readonly paymentPaths?: readonly PurchaseOutcomeRule[] }
export type BeforeEndGameScope = 'owner' | 'allPlayers'

export type ResolveChoiceHandler = (
  state: GameState,
  player: PlayerState,
  choice: string,
  ctx: {
    sourceCard: string
    actionContext?: Record<string, unknown>
    emitPrivateEvent?: (event: PrivateGameEvent) => void
    reportProtectedObservation?: (observation: ProtectedObservation) => void
  },
) => ActionFlow | void

export type BonusScoreLevel = {
  cost: Partial<Resource>
  score: number
  useWorkshopMaterials?: true
}

export type BonusScoringContext = {
  categories: readonly ScoreCategoryResult[]
  workshopMaterials?: Readonly<Partial<Pick<Resource, 'wood' | 'clay' | 'reed'>>>
}

export type CostedBonusHandler = (
  state: GameState,
  player: PlayerState,
  ctx: BonusScoringContext,
) => BonusScoreLevel[]

export type BonusScoreHandler = (state: GameState, player: PlayerState, ctx: BonusScoringContext) => number
export type SharedPostScoreHandler = (
  state: GameState,
  owner: PlayerState,
  summaries: PlayerScoreSummary[],
) => Array<{ playerId: string; score: number }>

export type ResourceCommitment = { playerId: string; resources: Partial<Resource> }

export type CardEffect = {
  id: string
  stageEligibility?: Partial<Record<RoundPreparationHook, (
    state: GameState, player: PlayerState, ctx: FlowEffectContext,
  ) => boolean>>
  timedRules?: readonly TimedRule[]
  projectInteractionRequest?: (state: GameState, player: PlayerState, request: InteractionRequest, actionId: string | undefined) => InteractionRequest
  computeResourceCommitments?: (state: GameState, owner: PlayerState) => readonly ResourceCommitment[]
  blockedVoluntaryDiscardResources?: (state: GameState, player: PlayerState) => readonly (keyof Resource)[]
  preHarvestGoodsWanted?: ResourceKey[]
  preHarvestGoodsWantedBeforeReap?: ResourceKey[]
  maySkipHarvestFieldPhase?: boolean
  purchaseFence?: (player: PlayerState) => { player: PlayerState; actionContext: Record<string, unknown> } | undefined
  onBuy?: FlowEffectHandlerWithPayment
  resolveChoice?: ResolveChoiceHandler
  contributeExtraTurn?: (state: GameState, player: PlayerState, ctx?: FlowEffectContext) => ActionFlow | void
  countExtraTurns?: (state: GameState, player: PlayerState, ctx?: FlowEffectContext) => number
  extraTurnBeforeWorkers?: boolean
  extraTurnGuest?: { where?: GuestPlacementScope }
  onBeforeWork?: FlowEffectHandler
  onAfterRevealAction?: FlowEffectHandler
  onPreparation?: FlowEffectHandler
  onEndPreparation?: FlowEffectHandler
  onWorkStart?: FlowEffectHandler
  onRoundStart?: FlowEffectHandler
  onHarvest?: FlowEffectHandler
  onRoundEnd?: FlowEffectHandler
  onEndTurn?: FlowEffectHandlerWithContext
  onReturnHome?: FlowEffectHandler
  onBeforeReturnHome?: FlowEffectHandler
  onStartReturnHome?: FlowEffectHandler
  onAfterReturnHome?: FlowEffectHandler
  onAfterRoundEnd?: FlowEffectHandler
  onBeforeHarvest?: FlowEffectHandler
  onStartHarvest?: FlowEffectHandler
  onStartHarvestFieldPhase?: FlowEffectHandler
  onHarvestFieldPhase?: FlowEffectHandler
  onEndHarvestFieldPhase?: FlowEffectHandler
  onAfterReap?: FlowEffectHandler
  onStartHarvestFeedingPhase?: FlowEffectHandler
  onHarvestFeedingPhase?: FlowEffectHandler
  onEndHarvestFeedingPhase?: FlowEffectHandler
  onEndHarvest?: FlowEffectHandler
  onAfterHarvest?: FlowEffectHandler
  onBeforeEndGame?: FlowEffectHandler
  onBeforeStartOfTurn?: FlowEffectHandler
  onBeforePlayerTurn?: (state: GameState, player: PlayerState) => { skipTurn?: boolean } | void
  onAllWorkersPlaced?: FlowEffectHandler
  computeBonusScore?: BonusScoreHandler
  computeCostedBonus?: CostedBonusHandler
  computeSharedPostScore?: SharedPostScoreHandler
  computeExtraRoomCapacity?: (player: PlayerState) => number
  getRuleContributions?: (player: Readonly<PlayerState>) => CardRuleContributions | void
  getStatePresentation?: (player: Readonly<PlayerState>) => CardStatePresentation | void
  computeHarvestFeedingOrderPriority?: (state: GameState, player: PlayerState) => number | void
  computeHarvestBreedOrderPriority?: (state: GameState, player: PlayerState) => number | void
  computeHarvestHeatingRoomDiscount?: (state: GameState, player: PlayerState) => number
  computePastureCapacityModifiers?: (
    player: PlayerState,
    state: GameState,
  ) => PastureCapacityModifier[]
  computeBreedThreshold?: BreedThresholdHandler
  computeBreedableAnimalCount?: BreedableAnimalCountHandler
  computeBreedOffspringCount?: BreedOffspringCountHandler
  computeBreedingPlaces?: BreedingPlacesHandler
  computeAnimalScoreAdjustment?: AnimalScoreAdjustmentHandler
  consumeAnimalPayment?: AnimalPaymentHandler
  onAnimalRemoved?: AnimalRemovedHandler
  onComputeAnimalZones?: (
    player: PlayerState,
    zones: AnimalZone[],
    state: GameState,
  ) => void | AnimalZone[]
  onComputeSharedAnimalZones?: SharedAnimalZoneHandler
  getInvalidAnimals?: (
    player: PlayerState,
    zone: AnimalZone,
    meeples: Meeple[],
    state: GameState,
  ) => Meeple[]
  onComputeSowableFields?: (player: PlayerState) => ExtraSowableField[]
  onSowExtraField?: (
    player: PlayerState, tile: FarmTilePosition, crop: ExtraSowableCrop, amount?: number, state?: GameState,
  ) => boolean
  modifySowAmount?: (context: SowAmountContext) => SowAmountModifier | undefined
  computeLockedFarmTiles?: (player: PlayerState) => FarmTilePosition[]
  getSpecialStablePositions?: (state: GameState, player: PlayerState) => FarmTilePosition[]
  applySpecialStable?: (state: GameState, player: PlayerState, position: FarmTilePosition) => boolean
  getBuiltSpecialStables?: (player: PlayerState) => FarmTilePosition[]
  returnSpecialStable?: (player: PlayerState, position: FarmTilePosition) => boolean
  enforceReorganizeOnLastHarvest?: (state: GameState, player: PlayerState) => boolean
  handHooks?: HandCardEffectHook[]
  beforeEndGameScope?: BeforeEndGameScope
  beforeEndGameMandatory?: boolean
}

export const getCardEffect = (id: string): CardEffect | null => {
  const active = requireActiveCardRegistry('getCardEffect')
  const sessionCtx = getCurrentSessionContext()
  const custom = sessionCtx?.customEffects.get(id)
  if (custom) return custom
  return active.getEffect(id) ?? null
}

const committedResources = (state: GameState): Map<string, Partial<Resource>> => {
  const totals = new Map<string, Partial<Resource>>()
  for (const owner of state.players) {
    for (const cardId of [...owner.improvements, ...owner.minorPlayed, ...owner.occupationPlayed]) {
      for (const commitment of getCardEffect(cardId)?.computeResourceCommitments?.(state, owner) ?? []) {
        const total = totals.get(commitment.playerId) ?? {}
        for (const [key, amount] of Object.entries(commitment.resources)) {
          const resource = key as keyof Resource
          total[resource] = (total[resource] ?? 0) + amount
        }
        totals.set(commitment.playerId, total)
      }
    }
  }
  return totals
}

export const resourceCommitmentsSatisfied = (state: GameState): boolean =>
  [...committedResources(state)].every(([playerId, resources]) => {
    const player = state.players.find((entry) => entry.id === playerId)
    return player !== undefined && Object.entries(resources).every(([key, amount]) =>
      (player.resources[key as keyof Resource] ?? 0) >= amount)
  })

export const withoutCommittedResources = <T>(state: GameState, run: () => T): T => {
  const supplies = state.players.map((player) => ({ player, resources: player.resources }))
  for (const [playerId, committed] of committedResources(state)) {
    const player = state.players.find((entry) => entry.id === playerId)
    if (!player) continue
    player.resources = { ...player.resources }
    for (const [key, amount] of Object.entries(committed)) {
      const resource = key as keyof Resource
      player.resources[resource] = Math.max(0, (player.resources[resource] ?? 0) - amount)
    }
  }
  try {
    return run()
  } finally {
    for (const { player, resources } of supplies) player.resources = resources
  }
}

const isCustomCard = (id: string) => id.startsWith('CUSTOM_')

export const runCardEffectHook = (
  state: GameState,
  player: PlayerState,
  cardId: string,
  hook: FlowCardEffectHook,
  paymentInfo?: PaymentInfo,
  ctx?: FlowEffectContext,
): ActionFlow | null => {
  const effect = getCardEffect(cardId)
  const owned = [...player.improvements, ...player.minorPlayed, ...player.occupationPlayed].includes(cardId)
  const handHook = isHandCardEffectHook(hook) && effect?.handHooks?.includes(hook) && [...player.minorHand, ...player.occupationHand].includes(cardId)
  if (!owned && !handHook && hook !== 'onBuy' && effect?.timedRules?.some(rule => rule.retainAfterCardLeaves)) {
    return retainedTimedRuleHook(state, player, cardId, hook, id => getCardEffect(id)?.timedRules ?? [], ctx) ?? null
  }
  if (ctx?.roundPreparation && !owned && !handHook && hook !== 'onBuy') return null
  const handler = effect?.[hook]
  if (!handler) return null
  try {
    if (hook === 'onBuy') {
      return (handler as FlowEffectHandlerWithPayment)(state, player, paymentInfo, ctx) ?? null
    }
    if (hook === 'onEndTurn') {
      return (handler as FlowEffectHandlerWithContext)(state, player, ctx) ?? null
    }
    return (handler as FlowEffectHandler)(state, player, ctx) ?? null
  } catch (err) {
    if (isCustomCard(cardId)) {
      console.warn(`[card-effects] custom card ${cardId} hook "${hook}" threw, skipping:`, err)
      return null
    }
    throw err
  }
}

export const shouldEnforceReorganizeOnLastHarvest = (
  state: GameState,
  player: PlayerState,
): boolean => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    const handler = effect?.enforceReorganizeOnLastHarvest
    if (!handler) continue
    try {
      if (handler(state, player)) return true
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(
          `[card-effects] custom card ${cardId} enforceReorganizeOnLastHarvest threw, skipping:`,
          err,
        )
        continue
      }
      throw err
    }
  }
  return false
}

export const getBreedThreshold = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  ctx: BreedThresholdContext,
): number => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let threshold = 2
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    const handler = effect?.computeBreedThreshold
    if (!handler) continue
    try {
      const next = handler(state, player, animalType, ctx)
      if (typeof next !== 'number' || Number.isNaN(next)) continue
      threshold = Math.min(threshold, Math.max(1, Math.floor(next)))
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} computeBreedThreshold threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return threshold
}

export const getBreedableAnimals = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  currentCount: number,
  ctx: BreedThresholdContext,
): { count: number; virtual: number } => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let count = Math.max(0, Math.floor(currentCount))
  let virtual = 0
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    const handler = effect?.computeBreedableAnimalCount
    if (!handler) continue
    try {
      const next = handler(state, player, animalType, count, ctx)
      if (typeof next !== 'number' || Number.isNaN(next)) continue
      const adjusted = Math.max(0, Math.floor(next))
      virtual += Math.max(0, adjusted - count)
      count = adjusted
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} computeBreedableAnimalCount threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return { count, virtual }
}

export const getBreedOffspringCount = (
  state: GameState,
  player: PlayerState,
  animalType: BreedAnimalType,
  ctx: BreedThresholdContext & { breedableCount: number },
): number => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let count = 1
  for (const cardId of allCards) {
    const handler = getCardEffect(cardId)?.computeBreedOffspringCount
    if (!handler) continue
    try {
      const next = handler(state, player, animalType, count, ctx)
      if (typeof next === 'number' && Number.isFinite(next)) count = Math.max(0, Math.floor(next))
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} computeBreedOffspringCount threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return count
}

export const getCardBreedingPlaces = (
  state: GameState,
  player: PlayerState,
  ctx: BreedThresholdContext,
): BreedingPlace[] =>
  [...(player.improvements ?? []), ...(player.minorPlayed ?? []), ...(player.occupationPlayed ?? [])].flatMap(cardId => {
    try {
      return [...getCardEffect(cardId)?.computeBreedingPlaces?.(state, player, ctx) ?? []]
    } catch (err) {
      if (!isCustomCard(cardId)) throw err
      console.warn(`[card-effects] custom card ${cardId} computeBreedingPlaces threw, skipping:`, err)
      return []
    }
  })

export const getAnimalScoreAdjustment = (
  state: GameState,
  player: PlayerState,
  animalType: AnimalKey,
  ctx: { quantity: number; baseScore: number; categoryKey: string },
): number => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let adjustment = 0
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    const handler = effect?.computeAnimalScoreAdjustment
    if (!handler) continue
    try {
      const next = handler(state, player, animalType, ctx)
      if (typeof next !== 'number' || Number.isNaN(next)) continue
      adjustment += next
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} computeAnimalScoreAdjustment threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return adjustment
}

type HarvestOrderPriorityHook = 'computeHarvestBreedOrderPriority' | 'computeHarvestFeedingOrderPriority'

const getHarvestOrderPriority = (
  state: GameState,
  player: PlayerState,
  hook: HarvestOrderPriorityHook,
): number => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let priority = 0
  for (const cardId of allCards) {
    const handler = getCardEffect(cardId)?.[hook]
    if (!handler) continue
    try {
      const next = handler(state, player)
      if (typeof next !== 'number' || Number.isNaN(next)) continue
      priority = Math.max(priority, Math.floor(next))
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} ${hook} threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return priority
}

export const getHarvestBreedOrderPriority = (
  state: GameState,
  player: PlayerState,
): number => getHarvestOrderPriority(state, player, 'computeHarvestBreedOrderPriority')

export const getHarvestFeedingOrderPriority = (
  state: GameState,
  player: PlayerState,
): number => getHarvestOrderPriority(state, player, 'computeHarvestFeedingOrderPriority')

export const consumeAnimalPaymentFromCardEffects = (
  state: GameState | undefined,
  player: PlayerState,
  animalType: AnimalKey,
  amount: number,
): number => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  let remaining = Math.max(0, Math.floor(amount))
  for (const cardId of allCards) {
    if (remaining <= 0) break
    const effect = getCardEffect(cardId)
    const handler = effect?.consumeAnimalPayment
    if (!handler) continue
    try {
      const consumed = handler(state, player, animalType, remaining)
      if (typeof consumed !== 'number' || Number.isNaN(consumed)) continue
      remaining -= Math.max(0, Math.min(remaining, Math.floor(consumed)))
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} consumeAnimalPayment threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return Math.max(0, Math.floor(amount)) - remaining
}

export const notifyAnimalsRemovedFromCardEffects = (
  state: GameState | undefined,
  player: PlayerState,
  counts: Partial<Record<AnimalKey, number>>,
): void => {
  const allCards = [
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ]
  for (const animalType of ALL_ANIMAL_KEYS) {
    const amount = Math.max(0, Math.floor(counts[animalType] ?? 0))
    if (amount <= 0) continue
    for (const cardId of allCards) {
      const effect = getCardEffect(cardId)
      const handler = effect?.onAnimalRemoved
      if (!handler) continue
      try {
        handler(state, player, animalType, amount)
      } catch (err) {
        if (isCustomCard(cardId)) {
          console.warn(`[card-effects] custom card ${cardId} onAnimalRemoved threw, skipping:`, err)
          continue
        }
        throw err
      }
    }
  }
}

export const shouldSkipPlayerTurn = (state: GameState, player: PlayerState): boolean => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  let skip = retainedTimedTurnSkip(state, player, id => getCardEffect(id)?.timedRules ?? [])
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    const handler = effect?.onBeforePlayerTurn
    if (!handler) continue
    try {
      const result = handler(state, player)
      if (result && result.skipTurn) skip = true
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} onBeforePlayerTurn threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return skip
}

export type ExtraTurnContribution = {
  key: string
  cardId?: string
  ownerPlayerId: string
  count: number
  flow: ActionFlow
  beforeWorkers: boolean
  activation: ActionFlow
  guest?: true
}

export type ExtraTurnProvider = (input: {
  state: GameState
  player: PlayerState
  actionHooks: ActionHookRegistry | undefined
}) => ExtraTurnContribution[]

const extraTurnProviders: ExtraTurnProvider[] = []

export const registerExtraTurnProvider = (provider: ExtraTurnProvider): void => {
  if (!extraTurnProviders.includes(provider)) extraTurnProviders.push(provider)
}

const extraTurnCardIds = (player: PlayerState): string[] => [
  ...player.improvements,
  ...player.minorPlayed,
  ...player.occupationPlayed,
]

const extraTurnCountForCard = (
  state: GameState,
  player: PlayerState,
  effect: CardEffect,
  actionHooks?: ActionHookRegistry,
): number => {
  if (effect.countExtraTurns) {
    const rawCount = effect.countExtraTurns(state, player, { actionHooks })
    return Number.isFinite(rawCount) ? Math.max(0, Math.floor(rawCount)) : 0
  }
  return effect.contributeExtraTurn?.(state, player, { actionHooks }) ? 1 : 0
}

const extraTurnCounter = (
  map: Record<string, number> | undefined,
  key: string,
): number => Math.max(0, Math.floor(map?.[key] ?? 0))

export const spentExtraTurns = (player: PlayerState, key: string): number =>
  extraTurnCounter(player._extraTurnSkipCountsByCard, key) +
  extraTurnCounter(player._extraTurnConsumedCountsByCard, key)

const extraTurnActivationFlow = (cardId: string): ActionFlow => ({
  type: 'leaf',
  actionId: 'activate-extra-turn',
  params: { cardId },
  sourceCard: cardId,
})

const cardExtraTurnContribution = (
  player: PlayerState,
  cardId: string,
  count: number,
  flow: ActionFlow,
): ExtraTurnContribution => ({
  key: cardId,
  cardId,
  ownerPlayerId: player.id,
  count,
  flow,
  beforeWorkers: getCardEffect(cardId)?.extraTurnBeforeWorkers === true,
  activation: extraTurnActivationFlow(cardId),
  ...(getCardEffect(cardId)?.extraTurnGuest ? { guest: true as const } : {}),
})

const collectCardExtraTurnContributions = (
  state: GameState,
  player: PlayerState,
  actionHooks?: ActionHookRegistry,
  includes: (cardId: string) => boolean = () => true,
): ExtraTurnContribution[] => {
  const contributions: ExtraTurnContribution[] = []
  for (const cardId of extraTurnCardIds(player)) {
    const effect = getCardEffect(cardId)
    if (!effect?.contributeExtraTurn || !includes(cardId)) continue
    try {
      const count = extraTurnCountForCard(state, player, effect, actionHooks)
      const remaining = Math.max(0, count - spentExtraTurns(player, cardId))
      if (remaining <= 0) continue
      const flow = effect.contributeExtraTurn(state, player, { actionHooks })
      if (flow) {
        contributions.push(cardExtraTurnContribution(player, cardId, remaining, flow))
      }
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} contributeExtraTurn threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  const owned = new Set(extraTurnCardIds(player))
  for (const source of timedRuleSources(state, player, id => getCardEffect(id)?.timedRules ?? [])) {
    if (owned.has(source.cardId) || !includes(source.cardId)) continue
    if (spentExtraTurns(player, source.cardId) > 0) continue
    const flow = timedExtraTurnFlow(state, player, source.cardId, source.rules)
    if (flow) contributions.push(cardExtraTurnContribution(player, source.cardId, 1, flow))
  }
  return contributions
}

export const collectGuestExtraTurnContributions = (
  state: GameState,
  player: PlayerState,
  actionHooks?: ActionHookRegistry,
): ExtraTurnContribution[] => [
  ...collectCardExtraTurnContributions(state, player, actionHooks, cardId => getCardEffect(cardId)?.extraTurnGuest !== undefined),
  ...extraTurnProviders.flatMap(provider => provider({ state, player, actionHooks })),
].filter(contribution => contribution.guest)

export const collectExtraTurnContributions = (
  state: GameState,
  player: PlayerState,
  actionHooks?: ActionHookRegistry,
): ExtraTurnContribution[] => {
  const contributions = collectCardExtraTurnContributions(state, player, actionHooks)
  for (const provider of extraTurnProviders) {
    contributions.push(...provider({ state, player, actionHooks }))
  }
  return contributions
}

export const collectExtraTurnFlow = (
  state: GameState,
  player: PlayerState,
  withWorkers = false,
  actionHooks?: ActionHookRegistry,
): { flow: ActionFlow; cardId?: string } | null => {
  const contributions = collectExtraTurnContributions(state, player, actionHooks)
    .filter((entry) => !withWorkers || entry.beforeWorkers)
  if (contributions.length === 0) return null
  if (withWorkers) {
    return {
      flow: {
        type: 'xor',
        children: [
          {
            type: 'leaf',
            actionId: 'place-farmer',
            choiceLabelKey: 'actions.place-farmer.name',
          },
          ...contributions.map((entry) => entry.activation),
        ],
      },
    }
  }
  if (contributions.length === 1) {
    const contribution = contributions[0]!
    return { flow: contribution.flow, cardId: contribution.cardId }
  }
  const activations = contributions.map((contribution) => contribution.activation)
  if (contributions.some((contribution) => contribution.cardId === undefined)) {
    return { flow: { type: 'xor', children: activations } }
  }
  return {
    flow: {
      type: 'parallel',
      mode: 'trigger-select',
      triggerSelectOnce: true,
      children: activations,
    },
  }
}

export const countPendingExtraTurns = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): number => {
  return collectExtraTurnContributions(state, player, actionHooks)
    .reduce((sum, contribution) => sum + contribution.count, 0)
}

export const consumePendingExtraTurns = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): number => {
  const contributions = collectCardExtraTurnContributions(state, player, actionHooks).filter(contribution => !contribution.guest)
  const consumed = contributions.reduce((sum, contribution) => sum + contribution.count, 0)
  if (consumed <= 0) return 0
  const next = { ...(player._extraTurnConsumedCountsByCard ?? {}) }
  for (const contribution of contributions) {
    next[contribution.key] = extraTurnCounter(next, contribution.key) + contribution.count
  }
  player._extraTurnConsumedCountsByCard = next
  return consumed
}

export const skipPendingExtraTurn = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): boolean => {
  const contribution = collectExtraTurnContributions(state, player, actionHooks)[0]
  if (!contribution) return false
  player._extraTurnSkipCountsByCard = {
    ...(player._extraTurnSkipCountsByCard ?? {}),
    [contribution.key]:
      extraTurnCounter(player._extraTurnSkipCountsByCard, contribution.key) + 1,
  }
  return true
}

export const hasPendingExtraTurn = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): boolean =>
  collectExtraTurnContributions(state, player, actionHooks).length > 0

export const getExtraRoomCapacity = (player: PlayerState): number => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  let extra = 0
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.computeExtraRoomCapacity) continue
    try {
      extra += effect.computeExtraRoomCapacity(player)
    } catch (err) {
      if (cardId.startsWith('CUSTOM_')) {
        console.warn(`[card-effects] custom card ${cardId} computeExtraRoomCapacity threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return extra
}

export const computeExtraSowableFields = (player: PlayerState): ExtraSowableField[] => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  const extras: ExtraSowableField[] = []
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.onComputeSowableFields) continue
    try {
      extras.push(...effect.onComputeSowableFields(player))
    } catch (err) {
      if (cardId.startsWith('CUSTOM_')) {
        console.warn(`[card-effects] custom card ${cardId} onComputeSowableFields threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return extras
}

export const handleSowExtraField = (
  player: PlayerState,
  tile: FarmTilePosition,
  crop: ExtraSowableCrop,
  amount?: number,
  state?: GameState,
): boolean => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.onSowExtraField) continue
    try {
      if (effect.onSowExtraField(player, tile, crop, amount, state)) return true
    } catch (err) {
      if (cardId.startsWith('CUSTOM_')) {
        console.warn(`[card-effects] custom card ${cardId} onSowExtraField threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return false
}

export const collectLockedFarmTileKeys = (player: PlayerState): Set<string> =>
  collectCardLockedFarmTileKeys(player, getPlacementBlockedFarmyardSpaceKeys(player))

export const collectCardLockedFarmTileKeys = (player: PlayerState, lockedKeys = new Set<string>()): Set<string> => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.computeLockedFarmTiles) continue
    try {
      const tiles = effect.computeLockedFarmTiles(player)
      tiles.forEach(tile => lockedKeys.add(positionKey(tile)))
    } catch (err) {
      if (cardId.startsWith('CUSTOM_')) {
        console.warn(`[card-effects] custom card ${cardId} computeLockedFarmTiles threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return lockedKeys
}

export type SpecialStableCandidate = {
  position: FarmTilePosition
  sourceCardId: string
}

export type BuiltSpecialStable = {
  position: FarmTilePosition
  sourceCardId: string
}

export const collectBuiltSpecialStables = (
  player: PlayerState,
): BuiltSpecialStable[] => {
  const allCards = new Set([
    ...(player.improvements ?? []),
    ...(player.minorPlayed ?? []),
    ...(player.occupationPlayed ?? []),
  ])
  const built: BuiltSpecialStable[] = []
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.getBuiltSpecialStables) continue
    try {
      const seen = new Set<string>()
      for (const position of effect.getBuiltSpecialStables(JSON.parse(JSON.stringify(player)) as PlayerState)) {
        if (!Number.isInteger(position?.row) || !Number.isInteger(position?.col)) continue
        const key = positionKey(position)
        if (seen.has(key)) continue
        seen.add(key)
        built.push({ position: { row: position.row, col: position.col }, sourceCardId: cardId })
      }
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} getBuiltSpecialStables threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return built
}

export const collectSpecialStablePositions = (
  state: GameState,
  player: PlayerState,
): SpecialStableCandidate[] => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  const candidates: SpecialStableCandidate[] = []
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.getSpecialStablePositions) continue
    try {
      for (const position of effect.getSpecialStablePositions(state, player)) {
        candidates.push({ position, sourceCardId: cardId })
      }
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} getSpecialStablePositions threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return candidates
}

export const applySpecialStableAt = (
  state: GameState,
  player: PlayerState,
  position: FarmTilePosition,
): { sourceCardId: string } | null => {
  const allCards = [
    ...player.improvements,
    ...player.minorPlayed,
    ...player.occupationPlayed,
  ]
  for (const cardId of allCards) {
    const effect = getCardEffect(cardId)
    if (!effect?.applySpecialStable) continue
    try {
      if (effect.applySpecialStable(state, player, position)) {
        return { sourceCardId: cardId }
      }
    } catch (err) {
      if (isCustomCard(cardId)) {
        console.warn(`[card-effects] custom card ${cardId} applySpecialStable threw, skipping:`, err)
        continue
      }
      throw err
    }
  }
  return null
}
