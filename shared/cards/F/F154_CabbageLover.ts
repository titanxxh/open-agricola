import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F154_CabbageLover'
const listener: CardListenerRegistration = {
  id: 'F154-cabbage-lover-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    const cooked = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + (event.paid.vegetable ?? 0), 0)
    const placeable = Math.min(cooked, context.player.resources.clay)
    if (placeable === 0) return
    return {
      flow: {
        type: 'xor',
        optional: true,
        children: Array.from({ length: placeable }, (_, index) => ({
          type: 'seq',
          children: [
            payLeaf({ cardId: CARD_ID, cost: { clay: index + 1 } }),
            { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { clay: index + 1 } },
          ],
        })),
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { vegetable: 1 }),
    computeBonusScore: (_state, player) => Math.min(5, getStoredResource(player, CARD_ID, 'clay')),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F154_CabbageLover = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Cabbage Lover",
    deck: "F",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["You immediately get 1 <VEGETABLE>. For each <VEGETABLE> that you turn into <FOOD>, you can place 1 <CLAY> from your supply on this card. During scoring, you get 1 <SCORE> each for up to 5 <CLAY> here."],
    cost: {},
    extraVp: true,
    players: "4+",
  },
  presentation: { counters: ['clay'] },
  impl: cardImpl,
})

export const F154_CabbageLover_impl = F154_CabbageLover.impl
