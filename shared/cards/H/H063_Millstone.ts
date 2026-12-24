import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { createEventQuery } from '../../events/query'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H063_Millstone'

const listener: CardListenerRegistration = {
  id: 'H063-millstone-after-bake-bread',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  handler: context => {
    const baked = createEventQuery(context.actionEvents ?? []).filter('resource.exchanged')
      .some(event => (event.paid.grain ?? 0) > 0 && (event.gained.food ?? 0) > 0)
    if (!baked) return
    return { flow: gainLeaf(CARD_ID, { food: 2 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H063_Millstone = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Millstone",
    deck: "H",
    number: 63,
    category: "FOOD_PROVIDER",
    desc: ["Each time you take a __Bake Bread__ action turning at least 1 <GRAIN> into <FOOD>, you get 2 additional <FOOD>."],
    cost: { stone: 1 },
  },
  impl: cardImpl,
})

export const H063_Millstone_impl = H063_Millstone.impl
