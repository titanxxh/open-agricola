import { defineMinorCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { futureMeeplesNode } from '../../actions/effects/internal/future-meeples'
import type { CardImpl } from '../registry'

const CARD_ID = 'G045_OvergrownPond'
const GOODS = ['wood', 'food'] as const

const alternate = (playerId: string, round: number, count: number, first: number): ActionFlow => ({
  ...futureMeeplesNode({
    cardId: CARD_ID,
    playerId,
    entries: Array.from({ length: count }, (_, index) => ({
      round: round + index + 1,
      resources: { [GOODS[(first + index) % 2]!]: 1 },
    })),
  }),
  sourceCard: CARD_ID,
  choiceLabelKey: `resources.${GOODS[first]}`,
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      const count = Math.min(4, 14 - state.round)
      if (count <= 0) return
      return { type: 'xor', children: [0, 1].map(first => alternate(player.id, state.round, count, first)) }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G045_OvergrownPond = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Overgrown Pond",
    deck: "G",
    number: 45,
    category: "FOOD_PROVIDER",
    desc: ["Alternate placing 1 <WOOD> and 1 <FOOD> on the next 4 Round spaces, starting with the Good of your choice. At the start of these Rounds, you get the Good."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    placesFutureRoundGoods: true,
  },
  impl: cardImpl,
})

export const G045_OvergrownPond_impl = G045_OvergrownPond.impl
