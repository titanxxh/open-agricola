import { defineMinorCard } from '../card-source'
import { canUseGuestThisRound, grantGuestLeaf } from '../helpers/guest-flow'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W083_GuestCot'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => {
      const food = gainLeaf(CARD_ID, { food: 2 })
      return canUseGuestThisRound(state) ? { type: 'seq', children: [food, grantGuestLeaf(CARD_ID)] } : food
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W083_GuestCot = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Guest Cot",
    deck: "W",
    number: 83,
    category: "ACTIONS_BOOSTER",
    desc: ["You immediately get a Guest token and 2 <FOOD>."],
    cost: { cider: 1 },
    passing: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W083_GuestCot_impl = W083_GuestCot.impl
