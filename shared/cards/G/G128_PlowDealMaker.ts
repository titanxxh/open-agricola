import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { plowAction } from '../../actions/effects/plow'
import { evaluateWithReservedResources } from '../helpers/reserved-resources'

const CARD_ID = 'G128_PlowDealMaker'

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-farmland', cardIds: [CARD_ID], scope: 'opponent',
    actionSpaces: ['farmland'], phases: ['before'], beforeAdmission: 'triggerOnly',
    handler: ({ state, player, ownerPlayer, actionHooks }) => {
      if (!ownerPlayer || !evaluateWithReservedResources(state, ownerPlayer, { food: 2 }, (s, p) =>
        plowAction.canBeExecutedByPlayer(s, p, { actionHooks }))) return
      return {
        sourceCard: CARD_ID,
        flow: {
          type: 'seq', optional: true, targetPlayerId: ownerPlayer.id,
          children: [
            { type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
              params: { food: 2, payerId: ownerPlayer.id, recipientPlayerId: player.id } },
            { type: 'leaf', actionId: 'plow', sourceCard: CARD_ID, actionContext: { trueAction: false } },
          ],
        },
      }
    },
  }],
} satisfies CardImpl

export const G128_PlowDealMaker = defineOccupationCard({
  meta: {
    id: "G128_PlowDealMaker",
    name: "Plow Deal Maker",
    deck: "G",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["Each time another player uses the __Farmland__ action space, you can pay that player 2 <FOOD> to also plow 1 <FIELD>."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const G128_PlowDealMaker_impl = G128_PlowDealMaker.impl
