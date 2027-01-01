import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { countFruitTurnedInto } from '../helpers/fruit-exchange'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W102_FruitCores'

const listener: CardListenerRegistration = {
  id: 'W102-fruit-cores-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    const food = countFruitTurnedInto(context, 'cider')
    return food > 0 ? { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID } : undefined
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W102_FruitCores = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruit Cores",
    deck: "W",
    number: 102,
    category: "FOOD_PROVIDER",
    desc: ["For each <FRUIT> that you turn into <CIDER>, you also get 1 <FOOD>."],
    cost: { fruit: 1 },
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W102_FruitCores_impl = W102_FruitCores.impl
