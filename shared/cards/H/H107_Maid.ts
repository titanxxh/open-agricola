import { defineOccupationCard } from '../card-source'
import { PaymentSolver } from '../../actions/payment'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H107_Maid'

export const H107_Maid = defineOccupationCard({
  meta: {
    id: "H107_Maid",
    name: "Maid",
    deck: "H",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["You do not need to pay an Occupation cost to play this card. Once your House is no longer made of <WOOD>, at the start of each Round, you get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID,
        zones: ['hand'],
        cardIds: [CARD_ID],
        actions: ['occupation'],
        phases: ['computeCosts'],
        cardCostCandidateMandatory: true,
        deriveCardCostCandidate: (ctx, c) =>
          ctx.cardId === CARD_ID && c.resources.food
            ? PaymentSolver.discountCardCostCandidate(c, CARD_ID, { food: c.resources.food })
            : null,
      },
    ],
    effect: {
      id: CARD_ID,
      onRoundStart: (_s, player) => (player.houseType !== 'wood' ? gainLeaf(CARD_ID, { food: 1 }) : undefined),
    },
  },
})
