import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf, payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H080_WoodenCrane'
const listener: CardListenerRegistration = {
  id: 'H080-wooden-crane-before-stone-space',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if ((space.gainPerRound.stone ?? 0) <= 0) return
    const free = gainLeaf(CARD_ID, { stone: 1 })
    return {
      flow: player.resources.food >= 1
        ? { type: 'xor', children: [free, payGainActionFlow({ cardId: CARD_ID, cost: { food: 1 }, gain: { stone: 2 } })] }
        : free,
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H080_WoodenCrane = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Wooden Crane",
    deck: "H",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <STONE> accumulation space, you get 1 additional <STONE>. If you pay 1 <FOOD>, you get 2 additional <STONE> instead of 1."],
    cost: { wood: 3 },
    vp: 1,
  },
  impl: cardImpl,
})

export const H080_WoodenCrane_impl = H080_WoodenCrane.impl
