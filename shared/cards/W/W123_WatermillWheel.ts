import { defineMinorCard } from '../card-source'
import { isMillSpace } from '../helpers/action-space-categories'
import { canUseGuestThisRound, grantGuestLeaf } from '../helpers/guest-flow'
import { payGainNode } from '../helpers/pay-gain-node'
import { isUsedThisRound, markUsedThisRoundLeaf } from '../helpers/round-token'
import type { CardImpl } from '../registry'

const CARD_ID = 'W123_WatermillWheel'

const cardImpl = {
  listeners: [{
    id: 'W123-watermill-wheel-before-mill-space',
    cardIds: [CARD_ID],
    actionSpaces: 'all',
    phases: ['before'],
    beforeAdmission: 'triggerOnly',
    handler: ({ state, player, space }) => {
      if (!isMillSpace(space) || !canUseGuestThisRound(state) || isUsedThisRound(state, player, CARD_ID)) return
      if (player.resources.food < 2) return
      return payGainNode({
        cardId: CARD_ID, cost: { food: 2 }, followUp: [markUsedThisRoundLeaf(state, CARD_ID), grantGuestLeaf(CARD_ID)],
      })
    },
  }],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W123_WatermillWheel = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Watermill Wheel",
    deck: "W",
    number: 123,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, when you use a Mill action space, you can pay 2 <FOOD> to immediately get 1 Guest token."],
    cost: { wood: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W123_WatermillWheel_impl = W123_WatermillWheel.impl
