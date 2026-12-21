import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'F007_WildGame'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { food: 5 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F007_WildGame = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Wild Game",
    deck: "F",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 5 <FOOD>. (Effectively, you are exchanging 1 <PIG> for 5 <FOOD>.)"],
    cost: { boar: 1 },
    passing: true,
  },
  impl: cardImpl,
})

export const F007_WildGame_impl = F007_WildGame.impl
