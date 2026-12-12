import type {
  ActionExecutionResult,
  Bonus,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  ExactCost,
  GameState,
  PaymentSolution,
  PlayerState,
  Resource,
  Trade,
} from '../../../contract/types'
import { getFarmyardTilePositions, positionKey } from '../../../domain/farm'
import { resolveCostPaymentSelection } from './payment-choice-result'
import { executeResolvedTypedFlatPayment } from './typed-flat'
import { canPayCost } from './enumerate'
import { getModifiersForCostType } from './cost-modifiers'
import { readExactCost, resolveUnitCostWithDelta } from './exact-cost'

export const getBuildRoomCost = (houseType: PlayerState['houseType']): Partial<Resource> => ({ [houseType]: 5, reed: 2 })

const readCostOverride = (
  actionContext?: Record<string, unknown>,
): Partial<Resource> | undefined => {
  const override = actionContext?.costOverride
  if (!override || typeof override !== 'object') return undefined
  return override as Partial<Resource>
}

export const readConstructCostDelta = (
  actionContext: Record<string, unknown> | undefined,
  costs: Partial<Resource> | undefined,
): Partial<Resource> | undefined => {
  if (costs && Object.keys(costs).length > 0) return costs
  return readExactCost(actionContext) ? undefined : readCostOverride(actionContext)
}

const resolveConstructUnitFee = (
  player: PlayerState,
  costDelta: Partial<Resource> | undefined,
  exactCost: ExactCost | undefined,
  nb: number,
): Partial<Resource> | null => {
  const defaultCost = getBuildRoomCost(player.houseType)
  if (resolveUnitCostWithDelta(defaultCost, exactCost, costDelta, nb) === null) {
    return null
  }
  return resolveUnitCostWithDelta(defaultCost, exactCost, costDelta, 1)
}

export type ConstructCostAdjustments = {
  trades?: Trade[]
  bonuses?: Bonus[]
  paymentResourceProviders?: CardProvidedPaymentResourceProvider[]
}

const appendConstructCostAdjustments = (
  cost: ComplexCost,
  adjustments?: ConstructCostAdjustments,
): ComplexCost => {
  const trades = adjustments?.trades ?? []
  const bonuses = adjustments?.bonuses ?? []
  const paymentResourceProviders = adjustments?.paymentResourceProviders ?? []
  if (trades.length === 0 && bonuses.length === 0 && paymentResourceProviders.length === 0) {
    return cost
  }
  return {
    ...cost,
    trades: trades.length > 0 ? [...(cost.trades ?? []), ...trades] : cost.trades,
    bonuses: bonuses.length > 0 ? [...(cost.bonuses ?? []), ...bonuses] : cost.bonuses,
    paymentResourceProviders: paymentResourceProviders.length > 0
      ? [...(cost.paymentResourceProviders ?? []), ...paymentResourceProviders]
      : cost.paymentResourceProviders,
  }
}

export type ConstructPaymentInput = {
  state: GameState
  player: PlayerState
  costs?: Partial<Resource>
  actionContext?: Record<string, unknown>
  adjustments?: ConstructCostAdjustments
}

export const buildConstructCost = ({
  player, costs, roomCount: nb, actionContext, adjustments,
}: ConstructPaymentInput & { roomCount: number }): ComplexCost | null => {
  const costDelta = readConstructCostDelta(actionContext, costs)
  const unitFee = resolveConstructUnitFee(
    player,
    costDelta,
    readExactCost(actionContext),
    nb,
  )
  if (unitFee === null) return null
  return appendConstructCostAdjustments({
    unitFee, nb, roomMaterial: player.houseType,
    ...(readExactCost(actionContext) || readCostOverride(actionContext) ? { unitPriceAlternatives: false } : {}),
  }, adjustments)
}

const countAvailableRoomTiles = (player: PlayerState) => {
  const occupied = new Set(player.roomTiles.map(positionKey))
  player.fields.forEach((field) =>
    occupied.add(positionKey({ row: field.row, col: field.col })),
  )
  player.farmTerrain?.forEach((tile) => occupied.add(positionKey(tile)))
  player.stableTiles.forEach((tile) => occupied.add(positionKey(tile)))
  player.pastures
    .flatMap((pasture) => pasture.tiles)
    .forEach((tile) => occupied.add(positionKey(tile)))
  return getFarmyardTilePositions(player).filter((tile) => !occupied.has(positionKey(tile))).length
}

const roomLimit = ({ player, actionContext }: ConstructPaymentInput): number => {
  const allowed = actionContext?.allowedRoomTypes
  if (Array.isArray(allowed) && !allowed.includes(player.houseType)) return 0
  return typeof actionContext?.maxRooms === 'number'
    ? Math.max(0, Math.floor(actionContext.maxRooms))
    : Infinity
}

const couldAffordMoreRooms = ({ player, state }: ConstructPaymentInput, cost: ComplexCost): boolean => {
  const modifiers = getModifiersForCostType(player, 'construct')
  const trades = [...(cost.trades ?? []), ...modifiers.filter(mod => mod.type === 'trade')]
  if (cost.paymentResourceProviders?.length || trades.some(trade => {
    if (trade.groupMin) return true
    if (trade.scope === 'unit') return false
    const outputs = Object.values(trade.to).filter(amount => amount > 0)
    return outputs.length !== 1 || outputs[0] !== 1
  })) return true

  const bonuses = [...(cost.bonuses ?? []), ...modifiers.filter(mod => mod.type === 'bonus')]
  if (!bonuses.length) return false
  const resources = { ...player.resources }
  for (const bonus of bonuses) {
    for (const { discount } of bonus.choices ?? [bonus]) {
      for (const [key, amount] of Object.entries(discount ?? {})) {
        const resource = key as keyof Resource
        if (amount > 0) resources[resource] = (resources[resource] ?? 0) + amount
      }
    }
  }
  const optimistic = { ...player, resources, activeModifiers: modifiers.filter(mod => mod.type !== 'bonus') }
  return canPayCost(optimistic, { ...cost, bonuses: undefined }, 'construct', state)
}

export const getBuildableRoomCounts = (
  input: ConstructPaymentInput,
  availableTiles = countAvailableRoomTiles(input.player),
): number[] => {
  const limit = Math.min(availableTiles, roomLimit(input))
  const counts: number[] = []
  for (let roomCount = 1; roomCount <= limit; roomCount += 1) {
    const cost = buildConstructCost({ ...input, roomCount })
    if (!cost) break
    if (canPayCost(input.player, cost, 'construct', input.state)) counts.push(roomCount)
    else if (roomCount < limit && !couldAffordMoreRooms(input, cost)) break
  }
  return counts
}

export const getMaxBuildableRooms = (input: ConstructPaymentInput): number =>
  getBuildableRoomCounts(input).at(-1) ?? 0

const ROOM_PAYMENT_OPTION_PREFIX = 'pay:room'

type SelectedRoomPayment = {
  type: 'selected'
  solution: PaymentSolution
}

type RoomPaymentSelectionResult = ActionExecutionResult | SelectedRoomPayment

const ROOM_PAYMENT_FAILURE: ActionExecutionResult = {
  type: 'fail',
  errorKey: 'log.buildRoomFail',
}

export const resolveRoomPaymentSelection = (input: ConstructPaymentInput & {
  roomCount: number
  paymentChoice?: string
}): RoomPaymentSelectionResult => {
  const { player, paymentChoice, state } = input
  if (input.roomCount < 1 || input.roomCount > roomLimit(input)) return ROOM_PAYMENT_FAILURE
  const cost = buildConstructCost(input)
  if (!cost) return ROOM_PAYMENT_FAILURE
  const resolved = resolveCostPaymentSelection(
    player,
    cost,
    ROOM_PAYMENT_OPTION_PREFIX,
    paymentChoice,
    ROOM_PAYMENT_FAILURE,
    { costType: 'construct', state },
  )
  if (resolved.type !== 'selected') return resolved
  return { type: 'selected', solution: resolved.solution }
}

export const executeResolvedRoomPayment = (
  player: PlayerState,
  resolution: SelectedRoomPayment,
) => {
  executeResolvedTypedFlatPayment(player, resolution, 'construct')
}
