import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { hasActionSpaceAcquisition } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F107_Wheedler'

const listener: CardListenerRegistration = {
  id: 'F107-wheedler-after-action-space-food',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['collect', 'gain'],
  handler: context => {
    if (!hasActionSpaceAcquisition(context, ['food'])) return
    return { flow: gainLeaf(CARD_ID, { food: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F107_Wheedler = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Wheedler",
    deck: "F",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["Each time you get <FOOD> from an action space, you get 1 additional <FOOD>. This does not apply to <FOOD> gained from other sources."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F107_Wheedler_impl = F107_Wheedler.impl
