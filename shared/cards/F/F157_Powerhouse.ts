import { defineOccupationCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F157_Powerhouse'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onWorkStart: (_state, player) => {
      const stone = player.resources.stone ?? 0
      const food = stone >= 5 ? 2 : stone >= 3 ? 1 : 0
      if (food === 0) return
      return gainLeaf(CARD_ID, { food })
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl


export const F157_Powerhouse = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Powerhouse",
    deck: "F",
    number: 157,
    category: "FOOD_PROVIDER",
    desc: ["At the start of each Work Phase, if you have at least 3 or 5 <STONE> in your supply, you get 1 or 2 <FOOD>, respectively."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const F157_Powerhouse_impl = F157_Powerhouse.impl
