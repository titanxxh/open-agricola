import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H138_FieldWorker'
const listener: CardListenerRegistration = {
  id: 'H138-field-worker-after-opponent-sow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['sow'],
  scope: 'opponent',
  mandatory: true,
  handler: ({ state }) => ({
    flow: gainLeaf(CARD_ID, state.players.length === 3 ? { grain: 1 } : { food: 1 }),
    sourceCard: CARD_ID,
  }),
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { wood: 2 }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H138_FieldWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Field Worker",
    deck: "H",
    number: 138,
    category: "GOODS_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <WOOD>. Each time another player sows in one or more <FIELD>, you get 1 <FOOD>. In a 3-player game, you get 1 <GRAIN> instead."],
    cost: {},
    players: "3+",
  },
  impl: cardImpl,
})

export const H138_FieldWorker_impl = H138_FieldWorker.impl
