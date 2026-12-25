import { defineMinorCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F062_BeehiveOven'
const listener: CardListenerRegistration = {
  id: 'F062-beehive-oven-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  handler: context => {
    const baked = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.paid.grain ?? 0) > 0 && (event.gained.food ?? 0) > 0)
    if (baked.length === 0 || baked.some(event => event.exchangeSource === CARD_ID)) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => ({ type: 'leaf', actionId: 'bake-bread', sourceCard: CARD_ID, optional: true }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F062_BeehiveOven = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Beehive Oven",
    deck: "F",
    number: 62,
    category: "FOOD_PROVIDER",
    desc: [
      "__Bake Bread__ action:",
      "<GRAIN> <ARROW> 4 <FOOD>",
      "When you build this Improvement, you can immediately take a __Bake Bread__ action. Each time you __Bake Bread__ not using this card, you also get 1 <FOOD>.",
    ],
    cost: { stone: 2 },
    vp: 1,
    isBaking: true,
    ovenIdentity: true,
    exchanges: [
      { from: { grain: 1 }, to: { food: 4 }, triggers: ['bake-bread'] },
    ],
  },
  impl: cardImpl,
})

export const F062_BeehiveOven_impl = F062_BeehiveOven.impl
