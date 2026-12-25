import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H139_BreadSeller'
const listener: CardListenerRegistration = {
  id: 'H139-bread-seller-after-bake',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['bake-bread'],
  scope: 'any',
  mandatory: true,
  handler: context => {
    const baker = context.triggerPlayer ?? context.player
    const food = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === baker.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + (event.paid.grain ?? 0), 0)
    if (food === 0) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => player.resources.grain >= 1
      ? {
          type: 'leaf',
          actionId: 'exchange',
          optional: true,
          sourceCard: CARD_ID,
          actionContext: { directTrade: { from: { grain: 1 }, to: { food: 5 }, sourceId: CARD_ID } },
        }
      : undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H139_BreadSeller = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Bread Seller",
    deck: "H",
    number: 139,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you can immediately sell exactly 1 <GRAIN> for 5 <FOOD>. Each time any player (including you) takes a __Bake Bread__ action, you get 1 <FOOD> per Bread."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H139_BreadSeller_impl = H139_BreadSeller.impl
