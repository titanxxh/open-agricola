import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F040_TripToTheLake'

const listener: CardListenerRegistration = {
  id: 'F040-trip-to-the-lake-before-fishing',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['fishing'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { food: 1, wood: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F040_TripToTheLake = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Trip to the Lake",
    deck: "F",
    number: 40,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you get an additional 1 <FOOD> and 1 <WOOD>."],
    cost: { reed: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const F040_TripToTheLake_impl = F040_TripToTheLake.impl
