import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { sumActionSpaceMovedToTriggerPlayerFromSpace } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H157_Dancer'
const listener: CardListenerRegistration = {
  id: 'H157-dancer-after-traveling-players',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: context => {
    if (!isTravelingPlayersSpaceId(context.space.id)) return
    const missing = 4 - sumActionSpaceMovedToTriggerPlayerFromSpace(context, 'food')
    if (missing <= 0) return
    return { flow: gainLeaf(CARD_ID, { food: missing }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H157_Dancer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Dancer",
    deck: "H",
    number: 157,
    category: "FOOD_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, if you get less than 4 <FOOD> from the space, you get the difference (to 4 <FOOD>) from the general supply."],
    cost: {},
    players: "4+",
  },
  impl: cardImpl,
})

export const H157_Dancer_impl = H157_Dancer.impl
