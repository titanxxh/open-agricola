import type {
  ActionExecutionResult,
  Bonus,
  CardProvidedPaymentResourceProvider,
  ComplexCost,
  GameState,
  PaymentSolution,
  PlayerState,
  Resource,
  Trade,
} from '../../../contract/types'
import { resolveCostPaymentSelection } from './payment-choice-result'
import { executeResolvedTypedFlatPayment } from './typed-flat'
import { canPayCost, computeAllBuyableCombinations } from './enumerate'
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

const roomPrice = ({ player, costs, actionContext }: ConstructPaymentInput, count: number) =>
  resolveUnitCostWithDelta(
    getBuildRoomCost(player.houseType),
    readExactCost(actionContext),
    readConstructCostDelta(actionContext, costs),
    count,
  )

export const buildConstructCost = (input: ConstructPaymentInput & { roomCount: number }): ComplexCost | null => {
  const { player, roomCount: nb, actionContext, adjustments } = input
  const total = roomPrice(input, nb)
  if (total === null) return null
  const unitFee = nb === 1 ? total : roomPrice(input, 1)
  if (unitFee === null) return null
  return appendConstructCostAdjustments({
    unitFee, nb, roomMaterial: player.houseType,
    ...(readExactCost(actionContext) || readCostOverride(actionContext) ? { unitPriceAlternatives: false } : {}),
  }, adjustments)
}

export const getRoomSelectionLimit = ({ player, actionContext }: Pick<ConstructPaymentInput, 'player' | 'actionContext'>): number => {
  const allowed = actionContext?.allowedRoomTypes
  if (Array.isArray(allowed) && !allowed.includes(player.houseType)) return 0
  const maxRooms = actionContext?.maxRooms
  const exactMax = readExactCost(actionContext)?.max
  return Math.max(0, Math.floor(Math.min(
    typeof maxRooms === 'number' ? maxRooms : Infinity,
    typeof exactMax === 'number' ? exactMax : Infinity,
  )))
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
    const maxDiscountByResource: Partial<Resource> = {}
    for (const { discount } of bonus.choices ?? [bonus]) {
      for (const [key, amount] of Object.entries(discount ?? {})) {
        const resource = key as keyof Resource
        if (amount > (maxDiscountByResource[resource] ?? 0)) maxDiscountByResource[resource] = amount
      }
    }
    for (const [key, amount] of Object.entries(maxDiscountByResource)) {
      const resource = key as keyof Resource
      resources[resource] = (resources[resource] ?? 0) + amount
    }
  }
  const optimistic = { ...player, resources, activeModifiers: modifiers.filter(mod => mod.type !== 'bonus') }
  return canPayCost(optimistic, { ...cost, bonuses: undefined }, 'construct', state)
}

function* searchRoomPayments<T>(
  input: ConstructPaymentInput,
  limit: number,
  minimum: 1 | 2,
  query: (cost: ComplexCost, amount: number) => T | false,
) {
  if (minimum > limit) return
  const base = buildConstructCost({ ...input, roomCount: minimum })
  if (!base) return
  for (let amount = minimum; amount <= limit; amount += 1) {
    const cost = amount === minimum ? base : { ...base, nb: amount }
    const result = query(cost, amount)
    if (result !== false) yield result
    else if (amount < limit && !couldAffordMoreRooms(input, cost)) return
  }
}

export const canAffordRooms = (input: ConstructPaymentInput, availableTiles: number, minimum: 1 | 2): boolean => {
  const { player, state, adjustments } = input
  const limit = Math.min(availableTiles, getRoomSelectionLimit(input))
  if (minimum > limit) return false
  if (!adjustments?.trades?.length && !adjustments?.bonuses?.length && !adjustments?.paymentResourceProviders?.length
    && !player.activeModifiers?.some(mod => mod.appliesTo.includes('construct'))) {
    const total = roomPrice(input, minimum)
    return total !== null && canPayCost(player, total, undefined, state)
  }
  const payments = searchRoomPayments(input, limit, minimum, cost => canPayCost(player, cost, 'construct', state))
  return !payments.next().done
}

export const affordableRoomPayments = (input: ConstructPaymentInput, availableTiles: number) =>
  searchRoomPayments(input, Math.min(availableTiles, getRoomSelectionLimit(input)), 1, (cost, amount) => {
    const solutions = computeAllBuyableCombinations(input.player, cost, undefined, 'construct', input.state)
    return solutions.length ? { amount, cost, solutions } : false
  })

const ROOM_PAYMENT_OPTION_PREFIX = 'pay:room'

type SelectedRoomPayment = {
  type: 'selected'
  cost: ComplexCost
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
  if (input.roomCount < 1 || input.roomCount > getRoomSelectionLimit(input)) return ROOM_PAYMENT_FAILURE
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
  return { type: 'selected', cost, solution: resolved.solution }
}

export const executeResolvedRoomPayment = (
  player: PlayerState,
  resolution: SelectedRoomPayment,
) => {
  executeResolvedTypedFlatPayment(player, resolution, 'construct')
}
