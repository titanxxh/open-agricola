import { defineMinorCard } from '../card-source'
import { countCanalsLeftInSupply, getCanalEdgesInReach } from '../../domain/canals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W114_FarmHands'
const MAX_FOOD = 3
const canalsFor = (food: number): number => food + 1

const cardImpl = {
  getBaseCosts: ({ state, player }) => {
    const buildable = Math.min(countCanalsLeftInSupply(state.players), getCanalEdgesInReach(player, canalsFor(MAX_FOOD)).length)
    return [1, 2, MAX_FOOD].filter(food => food === 1 || buildable > canalsFor(food - 1)).map(food => ({ food }))
  },
  effect: {
    id: CARD_ID,
    onBuy: (_state, _player, payment) => {
      const food = (payment?.originalFeeIndex ?? payment?.feeIndex ?? 0) + 1
      return { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: canalsFor(food) } } }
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
