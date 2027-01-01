import { defineMinorCard } from '../card-source'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W129_VillageWelfare'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundStart: (state, player) => state.round === 9 && player.houseType === 'wood' && player.rooms === 2
      ? gainLeaf(CARD_ID, { grain: 1, vegetable: 1, fruit: 1, cider: 1 })
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W129_VillageWelfare = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Village Welfare",
    deck: "W",
    number: 129,
    category: "GOODS_PROVIDER",
    desc: ["At the start of Round 9, if you still live in a Wooden House with exactly 2 Rooms, you get 1 <GRAIN>, 1 <VEGETABLE>, 1 <FRUIT>, and 1 <CIDER>."],
    cost: {},
    prerequisite: "Play in Round 8 or before",
    maxRound: 8,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W129_VillageWelfare_impl = W129_VillageWelfare.impl
