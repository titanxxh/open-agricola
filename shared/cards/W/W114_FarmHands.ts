import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { canStartGrantedAction } from '../helpers/granted-action'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W114_FarmHands'

const canalsFor = (food: number) => ({ cardId: CARD_ID, actionId: 'build-canals', actionContext: { exactCost: { max: food + 1 } } })

const payForCanals = (food: number): ActionFlow => {
  const { cardId, ...canals } = canalsFor(food)
  return { type: 'seq', children: [payLeaf({ cardId, cost: { food } }), { type: 'leaf', ...canals, sourceCard: cardId }] }
}

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player, _payment, context) => canStartGrantedAction(canalsFor(1), state, player, context?.actionHooks)
      ? { type: 'xor', optional: true, children: [1, 2, 3].map(payForCanals) }
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W114_FarmHands = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Farm Hands",
    deck: "W",
    number: 114,
    category: "FARM_PLANNER",
    desc: ["You can immediately build 2/3/4 Canals for 1/2/3 <FOOD>."],
    cost: {},
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W114_FarmHands_impl = W114_FarmHands.impl
