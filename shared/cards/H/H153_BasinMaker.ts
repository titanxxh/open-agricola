import { defineOccupationCard } from '../card-source'
import { createEventQuery } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { getStoredResource } from '../helpers/card-storage'
import { payLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H153_BasinMaker'
const listener: CardListenerRegistration = {
  id: 'H153-basin-maker-after-exchange',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['exchange'],
  handler: context => {
    const pigs = createEventQuery(context.actionEvents ?? context.transactionEvents)
      .filter('resource.exchanged', event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === context.player.id
        && (event.gained.food ?? 0) > 0)
      .reduce((sum, event) => sum + (event.paid.boar ?? 0), 0)
    const placeable = Math.min(pigs * 2, context.player.resources.wood)
    if (placeable === 0) return
    return {
      flow: {
        type: 'xor',
        optional: true,
        children: Array.from({ length: placeable }, (_, index) => ({
          type: 'seq',
          children: [
            payLeaf({ cardId: CARD_ID, cost: { wood: index + 1 } }),
            { type: 'leaf', actionId: 'store-on-card', sourceCard: CARD_ID, params: { wood: index + 1 } },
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
    computeBonusScore: (_state, player) => {
      const wood = getStoredResource(player, CARD_ID, 'wood')
      const tiers = [1, 3, 5, 7].filter(threshold => wood >= threshold).length
      return tiers > 0 ? tiers + 1 : 0
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H153_BasinMaker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Basin Maker",
    deck: "H",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["For each <PIG> that you turn into <FOOD>, you can place up to 2 of your <WOOD> here. During scoring, if there are at least 1/3/5/7 <WOOD> on this card, you get 2/3/4/5 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "4+",
  },
  presentation: { counters: ['wood'] },
  impl: cardImpl,
})

export const H153_BasinMaker_impl = H153_BasinMaker.impl
