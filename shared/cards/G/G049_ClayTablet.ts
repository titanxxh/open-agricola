import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'
import { payGainFlow } from '../helpers/pay-gain-node'

const CARD_ID = 'G049_ClayTablet'

const cardImpl = {
  prerequisiteCheck: player => player.houseType === 'clay',
  effect: {
    id: CARD_ID,
    onBeforeStartOfTurn: (state, player, context) => {
      const params = { exactCost: {} }
      if (!evaluateWithReservedResources(state, player, { clay: 2 }, (s, p) =>
        hasPlayableOccupationChoice(s, p, CARD_ID, params, context?.actionHooks))) return
      return payGainFlow({
        cardId: CARD_ID, cost: { clay: 2 },
        followUp: [{ type: 'leaf', actionId: 'occupation', params, sourceCard: CARD_ID }],
      })
    },
  },
} satisfies CardImpl

export const G049_ClayTablet = defineMinorCard({
  meta: {
    id: "G049_ClayTablet",
    name: "Clay Tablet",
    deck: "G",
    number: 49,
    category: "FOOD_PROVIDER",
    desc: ["Immediately before the Preparation Phase of each Round, you can return 2 <CLAY> to the general supply to play an Occupation without paying an Occupation cost."],
    cost: { clay: 1 },
    prerequisite: "Clay House",
    implemented: true,
  },
  impl: cardImpl,
})

export const G049_ClayTablet_impl = G049_ClayTablet.impl
