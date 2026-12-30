import { canAffordTrade, getExchangeCatalog } from '../../actions/effects/exchange'
import type { ActionHookRegistry } from '../../actions/hooks'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { BASIC_CONVERSION_SOURCE_ID } from '../basic-conversion'
import { payLeaf } from './pay-gain-node'

const FOOD_GOODS = ['grain', 'vegetable', 'fruit'] as const

export type FeedingFee = {
  cardId: string
  food: number
  actionHooks?: ActionHookRegistry
} & (
  | { decline: ActionFlow; unpaid?: never }
  | { unpaid: ActionFlow; decline?: never }
)

export const canCookForFood = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): boolean =>
  getExchangeCatalog({
    player,
    windows: state.roundPhase === 'feeding' ? ['anytime', 'harvest'] : ['anytime'],
    state,
    actionHooks,
  }).some((entry) => entry.sourceId !== BASIC_CONVERSION_SOURCE_ID
    && (entry.to.food ?? 0) > 0 && canAffordTrade(player, entry.trade, 1, state))

const payWithGoods = (fee: FeedingFee, good: (typeof FOOD_GOODS)[number], shortfall: number): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf',
      actionId: 'exchange',
      sourceCard: fee.cardId,
      actionContext: { directTrade: { from: { [good]: shortfall }, to: { food: shortfall }, sourceId: BASIC_CONVERSION_SOURCE_ID } },
    },
    payLeaf({ cardId: fee.cardId, cost: { food: fee.food } }),
  ],
})

export function feedingFeeFlow(state: GameState, player: PlayerState, fee: FeedingFee): ActionFlow {
  const pay = payLeaf({ cardId: fee.cardId, cost: { food: fee.food } })
  const shortfall = Math.max(0, fee.food - player.resources.food)
  if (shortfall === 0 && !fee.decline) return pay
  const canCook = shortfall > 0 && canCookForFood(state, player, fee.actionHooks)
  const children = [
    ...(shortfall === 0 || canCook ? [pay] : []),
    ...(shortfall > 0
      ? FOOD_GOODS.filter((good) => (player.resources[good] ?? 0) >= shortfall).map((good) => payWithGoods(fee, good, shortfall))
      : []),
    ...(fee.decline ? [fee.decline] : []),
  ]
  if (!children.length) return fee.unpaid!
  if (children.length === 1 && !canCook) return children[0]!
  return { type: 'xor', anytimeWindow: { allowed: true }, ...(canCook ? { requiresExplicitChoice: true } : {}), children }
}
