import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionStableConstructions, getRoomsBuiltThisAction } from '../helpers/construction-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F106_Architect'
const listener: CardListenerRegistration = {
  id: 'F106-architect-after-building',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['construct', 'stables'],
  handler: context => {
    const food = getRoomsBuiltThisAction(context, context.player.id) * 2 + getActionStableConstructions(context).length
    if (food === 0) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F106_Architect = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Architect",
    deck: "F",
    number: 106,
    category: "FOOD_PROVIDER",
    desc: ["From now on, you get 2 <FOOD> for each new Room that you add to your House and 1 <FOOD> for each new <STABLE> that you build."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F106_Architect_impl = F106_Architect.impl
