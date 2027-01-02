import { defineMinorCard } from '../card-source'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import { countCanalsLeftInSupply } from '../../domain/canals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W079_RiverPaling'

const oddRoundsAfter = (round: number) => [1, 3, 5, 7, 9, 11, 13].filter(next => next > round).slice(0, 3)

const cardImpl = {
  prerequisiteCheck: (_player, state) => {
    if (!state) return true
    const count = oddRoundsAfter(state.round).length
    return count > 0 && countCanalsLeftInSupply(state) >= count
  },
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => futureMeeplesNode({
      cardId: CARD_ID,
      playerId: player.id,
      entries: oddRoundsAfter(state.round).map(round => ({ round, resources: { canal: 1 } })),
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W079_RiverPaling = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "River Paling",
    deck: "W",
    number: 79,
    category: "FARM_PLANNER",
    desc: ["Place 1 Canal on each of the next 3 odd-numbered Round spaces. At the start of these Rounds, you can build the respective Canal at no cost."],
    cost: { food: 1 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W079_RiverPaling_impl = W079_RiverPaling.impl
