import { defineMinorCard } from '../card-source'
import { gainLeaf, payGainFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W110_FruitStall'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq',
      children: [
        gainLeaf(CARD_ID, { sheep: 1 }),
        payGainFlow({ cardId: CARD_ID, cost: { fruit: 1 }, gain: { boar: 1 } }),
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W110_FruitStall = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruit Stall",
    deck: "W",
    number: 110,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>. Additionally, you can pay 1 <FRUIT> to also get 1 <PIG>."],
    cost: { fruit: 1 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W110_FruitStall_impl = W110_FruitStall.impl
