import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasPlayableOccupationChoice } from '../../actions/effects/occupation'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'

const CARD_ID = 'F130_FishermansApprentice'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-fishing', cardIds: [CARD_ID], scope: 'opponent',
    actionSpaces: ['fishing'], phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ state, player, ownerPlayer, actionHooks, space }) => {
      const params = { exactCost: {} }
      if (!ownerPlayer || !evaluateWithReservedResources(state, ownerPlayer, { food: 1 }, (s, p) =>
        hasPlayableOccupationChoice(s, p, space.id, params, actionHooks))) return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'seq', optional: true, targetPlayerId: ownerPlayer.id,
          children: [
            { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
              params: { food: 1, payerId: ownerPlayer.id, recipientPlayerId: player.id } },
            { type: 'leaf', actionId: 'occupation', sourceCard: CARD_ID, params },
          ],
        },
      }
    },
  }],
} satisfies CardImpl

export const F130_FishermansApprentice = defineOccupationCard({
  meta: {
    id: "F130_FishermansApprentice",
    name: "Fisherman's Apprentice",
    deck: "F",
    number: 130,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time another player uses the __Fishing__ accumulation space, you can pay them 1 <FOOD> to immediately play an Occupation without paying an Occupation cost."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F130_FishermansApprentice_impl = F130_FishermansApprentice.impl
