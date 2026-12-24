import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'F076_Diary'

const listener: CardListenerRegistration = {
  id: 'F076-diary-after-occupation',
  cardIds: [CARD_ID],
  phases: ['after'],
  actions: ['occupation'],
  handler: () => ({ flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }),
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F076_Diary = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Diary",
    deck: "F",
    number: 76,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you play an Occupation, you get 1 <WOOD>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const F076_Diary_impl = F076_Diary.impl
