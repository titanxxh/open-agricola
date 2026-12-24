import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getActionFarmOperations } from '../helpers/farmyard-events'
import { countNewFenceEdges } from '../helpers/fence-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F110_HillFarmer'

const listener: CardListenerRegistration = {
  id: 'F110-hill-farmer-after-fence-or-plow',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['fence', 'plow'],
  handler: context => {
    const food = context.player.rooms === 2 ? 2 : context.player.rooms === 3 ? 1 : 0
    if (food === 0) return
    const built = context.actionId === 'fence'
      ? countNewFenceEdges(context) > 0
      : getActionFarmOperations(context)?.some(operation => operation.kind === 'plow')
    if (!built) return
    return { flow: gainLeaf(CARD_ID, { food }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F110_HillFarmer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Hill Farmer",
    deck: "F",
    number: 110,
    category: "FOOD_PROVIDER",
    desc: ["Each time you build 1 or more <FENCE> or plow 1 or more <FIELD>, you get 2 <FOOD> if you have exactly 2 Rooms and 1 <FOOD> if you have exactly 3 Rooms."],
    cost: {},
    players: "1+",
  },
  impl: cardImpl,
})

export const F110_HillFarmer_impl = F110_HillFarmer.impl
