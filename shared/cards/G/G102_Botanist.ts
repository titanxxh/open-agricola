import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G102_Botanist'

const listener: CardListenerRegistration = {
  id: 'G102-botanist-before-stone-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: context => {
    if ((context.space?.gainPerRound?.stone ?? 0) <= 0) return
    return {
      flow: {
        type: 'xor',
        children: [
          gainLeaf(CARD_ID, { food: 1, grain: 1 }),
          gainLeaf(CARD_ID, { food: 1, vegetable: 1 }),
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G102_Botanist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Botanist",
    deck: "G",
    number: 102,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you also get 1 <FOOD> and your choice of 1 <GRAIN> or 1 <VEGETABLE>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G102_Botanist_impl = G102_Botanist.impl
