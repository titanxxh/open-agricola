import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardImpl } from '../registry'

const CARD_ID = 'W018_FishingWeir'

const listener: CardListenerRegistration = {
  id: 'W018-fishing-weir-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: () => ({
    sourceCard: CARD_ID,
    flow: { type: 'leaf', actionId: 'build-canals', sourceCard: CARD_ID, optional: true, actionContext: { exactCost: { max: 1 } } },
  }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W018_FishingWeir = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fishing Weir",
    deck: "W",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also build 1 Canal at no cost."],
    cost: { wood: 1 },
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W018_FishingWeir_impl = W018_FishingWeir.impl
