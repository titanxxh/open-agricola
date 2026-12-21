import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { createEventQuery } from '../../events/query'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'G112_RamWrangler'

const listener: CardListenerRegistration = {
  id: 'G112-ram-wrangler-after-breed',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['breed'],
  handler: context => {
    const bredSheep = createEventQuery(context.actionEvents ?? context.transactionEvents).has('farm.animalBred', event =>
      (event.targetPlayerId ?? event.actorPlayerId) === context.player.id && (event.animals.sheep ?? 0) > 0)
    if (!bredSheep) return
    return { flow: gainLeaf(CARD_ID, { grain: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const G112_RamWrangler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Ram Wrangler",
    deck: "G",
    number: 112,
    category: "CROP_PROVIDER",
    desc: ["Each time after you breed <SHEEP>, you get 1 <GRAIN>."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const G112_RamWrangler_impl = G112_RamWrangler.impl
