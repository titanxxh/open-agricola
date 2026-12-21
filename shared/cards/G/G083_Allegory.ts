import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G083_Allegory'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { sheep: 1, boar: 1, cattle: 1 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G083_Allegory = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Allegory",
    deck: "G",
    number: 83,
    category: "LIVESTOCK_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <SHEEP>, 1 <PIG>, and 1 <CATTLE>."],
    cost: { wood: 5 },
    vp: 1,
  },
  impl: cardImpl,
})

export const G083_Allegory_impl = G083_Allegory.impl
