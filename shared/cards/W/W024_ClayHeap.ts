import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { sumGoodsGivenBySpace } from '../helpers/event-provenance'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W024_ClayHeap'

const listener: CardListenerRegistration = {
  id: 'W024-clay-heap-after-irrigation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: ['irrigation'],
  mandatory: true,
  handler: context => {
    const clay = sumGoodsGivenBySpace(context, 'clay')
    if (!clay) return
    const built = context.eventQuery.filter('farm.canalsBuilt', event => event.actorPlayerId === context.player.id)
      .reduce((count, event) => count + event.edges.length, 0)
    if (built > clay) return { sourceCard: CARD_ID, flow: gainLeaf(CARD_ID, { clay: built - clay }) }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W024_ClayHeap = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clay Heap",
    deck: "W",
    number: 24,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Irrigation__ action space, you get 1 <CLAY> for each Canal that you build during that action (instead of 1 <CLAY> total)."],
    cost: { wood: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W024_ClayHeap_impl = W024_ClayHeap.impl
