import { defineMinorCard } from '../card-source'
import { grantGuestLeaf } from '../helpers/guest-flow'
import { payThenActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'W122_HarvestFestival'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onEndHarvest: (state, player) => {
      if (state.round >= 14 || !player.resources.cider) return
      return payThenActionFlow({
        cardId: CARD_ID, cost: { cider: 1 }, action: grantGuestLeaf(CARD_ID, { round: state.round + 1 }),
      }).flow
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W122_HarvestFestival = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Harvest Festival",
    deck: "W",
    number: 122,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Harvest, you can pay 1 <CIDER> to get 1 Guest token."],
    cost: {},
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W122_HarvestFestival_impl = W122_HarvestFestival.impl
