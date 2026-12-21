import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G007_BarkBreads'

const woodForFood = (amount: number): ActionFlow => ({
  type: 'leaf',
  actionId: 'exchange',
  sourceCard: CARD_ID,
  actionContext: {
    directTrade: { from: { wood: amount }, to: { food: amount }, sourceId: CARD_ID },
  },
})

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq' as const,
      children: [
        gainLeaf(CARD_ID, { food: 2 }),
        { type: 'xor' as const, optional: true, children: [woodForFood(1), woodForFood(2)] },
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G007_BarkBreads = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Bark Breads",
    deck: "G",
    number: 7,
    category: "FOOD_PROVIDER",
    desc: ["You immediately get 2 <FOOD>. Also, you can immediately exchange up to 2 <WOOD> for 1 <FOOD> each."],
    cost: { wood: 1 },
    passing: true,
  },
  impl: cardImpl,
})

export const G007_BarkBreads_impl = G007_BarkBreads.impl
