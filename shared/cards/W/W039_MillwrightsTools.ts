import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { millBonusFlow } from '../helpers/mill'
import type { CardImpl } from '../registry'

const CARD_ID = 'W039_MillwrightsTools'

const listener: CardListenerRegistration = {
  id: 'W039-millwrights-tools-after-own-mill',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  mandatory: true,
  handler: ({ state, player, space }) => {
    const flow = space.coveredBy ? millBonusFlow(state, player, space.coveredBy) : undefined
    return flow && { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W039_MillwrightsTools = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Millwright's Tools",
    deck: "W",
    number: 39,
    category: "ACTIONS_BOOSTER",
    desc: ["From now on, you get the Mill bonus even when using one of your own Mill action spaces."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W039_MillwrightsTools_impl = W039_MillwrightsTools.impl
