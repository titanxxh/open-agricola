import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { gainLeaf } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W023_HouseBrew'

const listener: CardListenerRegistration = {
  id: 'W023-house-brew-before-day-laborer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: ['day-laborer'],
  handler: ({ state, player }) => isUsedThisRound(state, player, CARD_ID) ? undefined : {
    sourceCard: CARD_ID,
    flow: { type: 'seq', children: [markUsedThisRoundLeaf(state, CARD_ID), gainLeaf(CARD_ID, { cider: 1 })] },
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W023_HouseBrew = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "House Brew",
    deck: "W",
    number: 23,
    category: "GOODS_PROVIDER",
    desc: ["Once per Round, when you use the __Day Laborer__ action space, you also get 1 <CIDER>."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W023_HouseBrew_impl = W023_HouseBrew.impl
