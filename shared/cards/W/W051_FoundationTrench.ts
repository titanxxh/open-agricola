import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { getRoomsBuiltThisAction } from '../helpers/construction-events'
import type { CardImpl } from '../registry'

const CARD_ID = 'W051_FoundationTrench'

const listener: CardListenerRegistration = {
  id: 'W051-foundation-trench-after-rooms',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['construct'],
  handler: context => getRoomsBuiltThisAction(context) === 0 ? undefined : {
    sourceCard: CARD_ID,
    flow: { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: 1 } } },
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W051_FoundationTrench = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Foundation Trench",
    deck: "W",
    number: 51,
    category: "FARM_PLANNER",
    desc: ["Each time you build one or more Rooms, you can also build exactly 1 Canal at no cost."],
    cost: { clay: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W051_FoundationTrench_impl = W051_FoundationTrench.impl
