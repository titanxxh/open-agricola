import { canAffordTrade, getExchangeCatalog } from '../../actions/effects/exchange'
import type { ActionHookRegistry } from '../../actions/hooks'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { BASIC_CONVERSION_SOURCE_ID } from '../basic-conversion'
import { payLeaf } from './pay-gain-node'

const CROPS = ['grain', 'vegetable'] as const

/** A food fee charged in the Feeding phase. Say what declining does, or what a fee nobody can pay becomes. */
export type FeedingFee = {
  cardId: string
  food: number
  actionHooks?: ActionHookRegistry
} & (
  | { /** The player may refuse, e.g. by discarding the card. */ decline: ActionFlow; unpaid?: never }
  | { /** The fee is mandatory; this replaces it when no food can be raised, e.g. a begging card. */ unpaid: ActionFlow; decline?: never }
)

/** True when an exchange the player can use now, such as cooking on a Fireplace, yields food. */
export const canCookForFood = (state: GameState, player: PlayerState, actionHooks?: ActionHookRegistry): boolean =>
  getExchangeCatalog({
    player,
    windows: state.roundPhase === 'feeding' ? ['anytime', 'harvest'] : ['anytime'],
    state,
    actionHooks,
  }).some((entry) => (entry.to.food ?? 0) > 0 && canAffordTrade(player, entry.trade, 1, state))

// The Feeding-phase anytime menu lists only cooking, so the basic crop -> food conversion runs here
// as a standard exchange before the fee is paid.
const payWithCrop = (fee: FeedingFee, crop: (typeof CROPS)[number], shortfall: number): ActionFlow => ({
  type: 'seq',
  children: [
    {
      type: 'leaf',
      actionId: 'exchange',
      sourceCard: fee.cardId,
      actionContext: { directTrade: { from: { [crop]: shortfall }, to: { food: shortfall }, sourceId: BASIC_CONVERSION_SOURCE_ID } },
    },
    payLeaf({ cardId: fee.cardId, cost: { food: fee.food } }),
  ],
})

/**
 * The flow for a Feeding-phase food fee. Food the player can still raise counts: the anytime window stays
 * open for cooking, the choice waits for the player while cooking could fund the fee, and 1 grain or
 * 1 vegetable per missing food converts through the basic conversion.
 */
export function feedingFeeFlow(state: GameState, player: PlayerState, fee: FeedingFee): ActionFlow {
  const pay = payLeaf({ cardId: fee.cardId, cost: { food: fee.food } })
  const shortfall = Math.max(0, fee.food - player.resources.food)
  if (shortfall === 0 && !fee.decline) return pay
  const canCook = shortfall > 0 && canCookForFood(state, player, fee.actionHooks)
  const children = [
    ...(shortfall === 0 || canCook ? [pay] : []),
    ...(shortfall > 0 ? CROPS.filter((crop) => player.resources[crop] >= shortfall).map((crop) => payWithCrop(fee, crop, shortfall)) : []),
    ...(fee.decline ? [fee.decline] : []),
  ]
  if (!children.length) return fee.unpaid!
  if (children.length === 1 && !canCook) return children[0]!
  return { type: 'xor', anytimeWindow: { allowed: true }, ...(canCook ? { requiresExplicitChoice: true } : {}), children }
}
