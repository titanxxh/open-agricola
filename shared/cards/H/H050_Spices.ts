import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getPlayerCookeryCards } from '../helpers/cookery'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H050_Spices'
const listener: CardListenerRegistration = {
  id: 'H050-spices-after-cooking',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    const cookery = new Set(getPlayerCookeryCards(context.player).map(card => card.id))
    const food = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0 && event.exchangeSource !== undefined && cookery.has(event.exchangeSource))
      .reduce((sum, event) => sum + (event.paid.vegetable ?? 0) + (event.paid.cattle ?? 0) + (event.paid.boar ?? 0), 0)
    if (food === 0) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H050_Spices = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Spices",
    deck: "H",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use a Cooking Improvement to turn 1 <VEGETABLE>, <CATTLE>, or <PIG> into <FOOD>, you get 1 additional <FOOD>."],
    cost: {},
  },
  impl: cardImpl,
})

export const H050_Spices_impl = H050_Spices.impl
