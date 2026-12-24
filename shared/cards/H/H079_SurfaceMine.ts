import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H079_SurfaceMine'

const listener: CardListenerRegistration = {
  id: 'H079-surface-mine-before-day-laborer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['day-laborer'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { stone: 3 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H079_SurfaceMine = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Surface Mine",
    deck: "H",
    number: 79,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you also get 3 <STONE>."],
    cost: {},
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
  },
  impl: cardImpl,
})

export const H079_SurfaceMine_impl = H079_SurfaceMine.impl
