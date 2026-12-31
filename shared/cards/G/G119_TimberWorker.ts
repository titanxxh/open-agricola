import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { returnToSpaceThenGainFlow } from '../helpers/pay-gain-node'
import { nextUserCollects } from '../helpers/next-user-goods'
import type { CardImpl } from '../registry'

const CARD_ID = 'G119_TimberWorker'
const listener: CardListenerRegistration = {
  id: 'G119-timber-worker-immediately-after-space',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: 'all',
  handler: ({ player, space }) => player.resources.food >= 1
    ? returnToSpaceThenGainFlow({ cardId: CARD_ID, targetSpaceId: space.id, cost: { food: 1 }, gain: { wood: 1 } })
    : undefined,
}

const cardImpl = {
  listeners: [listener, nextUserCollects(CARD_ID, 'food')],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G119_TimberWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Timber Worker",
    deck: "G",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately after each time you use an action space, you can place 1 <FOOD> from your supply on that space to get 1 <WOOD>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G119_TimberWorker_impl = G119_TimberWorker.impl
