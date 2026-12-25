import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getAccumulationCollection } from '../helpers/event-provenance'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H069_ForestFruitBooth'
const listener: CardListenerRegistration = {
  id: 'H069-forest-fruit-booth-after-taking-wood',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect'],
  handler: context => {
    const wood = getAccumulationCollection(context)?.resources.wood ?? 0
    if (wood < 4) return
    return payGainNode({ cardId: CARD_ID, cost: { food: Math.max(1, 8 - wood) }, gain: { vegetable: 1 } })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H069_ForestFruitBooth = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Forest Fruit Booth",
    deck: "H",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Each time you take at least 4/5/6/7 <WOOD> from an accumulation space, you can also buy 1 <VEGETABLE> for 4/3/2/1 <FOOD>."],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const H069_ForestFruitBooth_impl = H069_ForestFruitBooth.impl
