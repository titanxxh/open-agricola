import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { countCanalsLeftInSupply, getCanalEdgesInReach } from '../../domain/canals'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W114_FarmHands'
const MAX_FOOD = 3

const payForCanals = (food: number): ActionFlow => ({
  type: 'seq',
  children: [
    payLeaf({ cardId: CARD_ID, cost: { food } }),
    { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: food + 1 } } },
  ],
})

const cardImpl = {
  prerequisiteCheck: player => player.resources.food > 0,
  effect: {
    id: CARD_ID,
    onBuy: ({ players }, player) => {
      const buildable = Math.min(countCanalsLeftInSupply(players), getCanalEdgesInReach(player, MAX_FOOD + 1).length)
      const children = [1, 2, MAX_FOOD].filter(food => food === 1 || buildable > food).map(payForCanals)
      return children.length === 1 ? children[0]! : { type: 'xor', children }
    },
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
