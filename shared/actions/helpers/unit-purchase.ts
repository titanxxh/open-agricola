import { collectFarmChoiceCostAdjustments } from '../../cards/card-listeners'
import { recordActionCostAttribution } from '../../cards/helpers/card-state'
import type {
  ActionCostAttribution,
  ActionExecutionContext,
  ActionExecutionResult,
  ChoiceEffectPreview,
  ComplexCost,
  GameState,
  InteractionRequest,
  PlayerState,
  Resource,
  Trade,
  TradeUsage,
} from '../../contract/types'
import { requireActionHookRegistry } from '../hooks'
import { refreshChoiceOptions } from './refresh-choice-options'
import { describePaymentEffectPreview, PaymentSolver } from '../payment'
import type { PayChildOptions } from './pay-child'

export type UnitPurchase = {
  actionId: 'build-canals' | 'plant-fruit-trees' | 'grow-fruit-trees'
  optionPrefix: string
  unitCost: Partial<Resource>
}

export type UnitPurchaseContext = { state: GameState; player: PlayerState }
  & Partial<Pick<ActionExecutionContext, 'space' | 'sourceCard' | 'actionHooks' | 'params' | 'actionContext'>>

export type UnitQuote = {
  baseCost: Partial<Resource>
  paymentCost: ComplexCost
  costAttribution: ActionCostAttribution[]
}

export const readUnitActionContext = ({ actionContext, params }: UnitPurchaseContext): Record<string, unknown> | undefined =>
  actionContext ?? params?.actionContext as Record<string, unknown> | undefined

export const readUnitLimit = (context: UnitPurchaseContext): number | undefined =>
  PaymentSolver.readExactCost(readUnitActionContext(context))?.max

export const baseUnitCost = (purchase: UnitPurchase, context: UnitPurchaseContext, count: number): Partial<Resource> | null =>
  PaymentSolver.resolveUnitCostWithDelta(
    purchase.unitCost, PaymentSolver.readExactCost(readUnitActionContext(context)), undefined, count,
  )

type SpentTrades = Record<string, number>

const readSpentTrades = (context: UnitPurchaseContext): SpentTrades =>
  (readUnitActionContext(context)?.spentTrades ?? {}) as SpentTrades

const tradesLeft = (trades: Trade[], spent: SpentTrades): Trade[] => trades.flatMap(trade => {
  const used = spent[trade.sourceId ?? ''] ?? 0
  if (used === 0 || trade.scope === 'unit' || trade.max === undefined) return [trade]
  return used < trade.max ? [{ ...trade, max: trade.max - used }] : []
})

const addSpentTrades = (spent: SpentTrades, used: readonly TradeUsage[]): SpentTrades =>
  used.reduce((sum, { trade, times }) => trade.sourceId ? { ...sum, [trade.sourceId]: (sum[trade.sourceId] ?? 0) + times } : sum, spent)

export const quoteUnits = (purchase: UnitPurchase, context: UnitPurchaseContext, count: number): UnitQuote | null => {
  const baseCost = baseUnitCost(purchase, context, count)
  const unitFee = baseUnitCost(purchase, context, 1)
  if (!baseCost || !unitFee) return null
  const paymentCost: ComplexCost = { unitFee, nb: count }
  const isFree = Object.keys(baseCost).length === 0
  if (isFree || !context.actionHooks) return { baseCost, paymentCost, costAttribution: [] }
  const { state, player, space, sourceCard, params } = context
  const { costs, trades: offered, bonuses, paymentResourceProviders, costAttribution } = collectFarmChoiceCostAdjustments(
    requireActionHookRegistry(context.actionHooks), state, player, purchase.actionId, { ...params, unitCount: count },
    space, { sourceCard, actionContext: readUnitActionContext(context) },
  )
  const trades = tradesLeft(offered, readSpentTrades(context))
  return {
    baseCost,
    costAttribution,
    paymentCost: {
      ...paymentCost,
      ...(Object.keys(costs).length > 0 ? { fee: costs } : {}),
      ...(trades.length > 0 ? { trades } : {}),
      ...(bonuses.length > 0 ? { bonuses } : {}),
      ...(paymentResourceProviders.length > 0 ? { paymentResourceProviders } : {}),
    },
  }
}

const isFreeQuote = ({ baseCost }: UnitQuote): boolean => Object.keys(baseCost).length === 0

export const countAffordableUnits = (purchase: UnitPurchase, context: UnitPurchaseContext, limit: number): number => {
  let affordable = 0
  for (let count = 1; count <= limit; count += 1) {
    const quote = quoteUnits(purchase, context, count)
    if (!quote) break
    if (!isFreeQuote(quote) && !PaymentSolver.canAffordTypedFlatCost(context.player, quote.paymentCost, undefined, context.state)) break
    affordable = count
  }
  return affordable
}

type UnitPayment =
  | { type: 'selected'; payChild: PayChildOptions | undefined; quote: UnitQuote; spentTrades: SpentTrades }
  | Extract<ActionExecutionResult, { type: 'request' | 'fail' }>

export const settleUnitPayment = (
  purchase: UnitPurchase,
  context: UnitPurchaseContext,
  count: number,
  { choice, paymentId, farmPayload }: { choice?: string; paymentId: string; farmPayload: Record<string, unknown> },
): UnitPayment => {
  const failure = { type: 'fail', errorKey: 'log.payFail', recoverable: true } as const
  const quote = quoteUnits(purchase, context, count)
  if (!quote) return failure
  if (isFreeQuote(quote)) return { type: 'selected', payChild: undefined, quote, spentTrades: readSpentTrades(context) }
  const payment = PaymentSolver.resolveTypedFlatPaymentSelection(
    context.player, quote.paymentCost, purchase.optionPrefix, choice, failure, undefined, context.state,
  )
  if (payment.type === 'request') return { ...payment, extraData: { actionContextWrite: { farmPayload } } }
  if (payment.type !== 'selected') return failure
  return {
    type: 'selected',
    quote,
    spentTrades: addSpentTrades(readSpentTrades(context), payment.solution.tradesUsed),
    payChild: {
      cost: quote.paymentCost,
      optionPrefix: purchase.optionPrefix,
      paymentChoice: choice,
      paymentId,
      sourceCard: context.sourceCard,
      sourceActionId: context.space?.id,
    },
  }
}

export const recordUnitDiscount = (player: PlayerState, { baseCost, paymentCost, costAttribution }: UnitQuote): void => {
  if (costAttribution.length === 0) return
  const finalCost: Partial<Resource> = { ...baseCost }
  for (const [key, delta] of Object.entries(paymentCost.fee ?? {}) as [keyof Resource, number][]) {
    finalCost[key] = Math.max(0, (finalCost[key] ?? 0) + delta)
  }
  recordActionCostAttribution(player, costAttribution, baseCost, finalCost)
}

export const refreshUnitPayment = (
  purchase: UnitPurchase, context: UnitPurchaseContext, count: number | undefined, request: Extract<InteractionRequest, { kind: 'choice' }>,
): InteractionRequest => {
  const quote = count === undefined ? null : quoteUnits(purchase, context, count)
  return quote
    ? PaymentSolver.refreshCostPaymentChoice(request, context.player, quote.paymentCost, purchase.optionPrefix, { state: context.state })
    : { ...request, options: refreshChoiceOptions(request.options, []) }
}

export const describeUnitPayments = (
  purchase: UnitPurchase, context: UnitPurchaseContext, count: number,
): { amount: number; paymentOptions: Extract<ChoiceEffectPreview, { kind: 'payment' }>[] } => {
  const { state, player } = context
  const quote = quoteUnits(purchase, context, count)
  const solutions = quote && !isFreeQuote(quote)
    ? PaymentSolver.computeOptions(state, state.players.indexOf(player), quote.paymentCost, { actionId: purchase.actionId, costType: 'none' })
    : []
  return {
    amount: count,
    paymentOptions: solutions.length > 0
      ? solutions.map(solution => describePaymentEffectPreview(solution, false, { paymentResourceProviders: quote?.paymentCost.paymentResourceProviders }))
      : [{ kind: 'payment', resourcesPaid: quote?.baseCost ?? {} }],
  }
}
