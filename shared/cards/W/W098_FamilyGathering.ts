import { defineMinorCard } from '../card-source'
import { canUseGuestThisRound, grantGuestLeaf } from '../helpers/guest-flow'
import { payThenActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W098_FamilyGathering'

const cardImpl = {
  listeners: [{
    id: 'W098-family-gathering-after-renovation',
    cardIds: [CARD_ID],
    actions: ['renovate-house'],
    phases: ['after'],
    handler: ({ state, player }) => {
      const cider = Math.floor(player.rooms / 2)
      if (!canUseGuestThisRound(state) || (player.resources.cider ?? 0) < cider) return
      return payThenActionFlow({ cardId: CARD_ID, cost: { cider }, action: grantGuestLeaf(CARD_ID) })
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W098_FamilyGathering = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Family Gathering",
    deck: "W",
    number: 98,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you renovate, you can immediately pay 1 <CIDER> for every 2 Rooms of your House (rounded down) to get exactly 1 Guest token."],
    cost: {},
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W098_FamilyGathering_impl = W098_FamilyGathering.impl
