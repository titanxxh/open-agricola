import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import { cardCountsAs } from '../helpers/card-type'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'F048_GoldenRose'

const cardImpl = {
  prerequisiteCheck: p => getLogicalFields(p).some(f => f.stacks.some(stack => stack.remaining > 0)),
  listeners: [{
    id: CARD_ID + '-food', cardIds: [CARD_ID], actions: ['occupation', 'improvement'], phases: ['computeCosts'],
    cardCostCandidateMandatory: true,
    deriveCardCostCandidate: ({ cardId, actionId, player }, c) => {
      if (actionId === 'improvement' && (!cardId || !cardCountsAs(cardId, 'minor', player))) return null
      if (c.sources.includes(CARD_ID)) return null
      return PaymentSolver.discountCardCostCandidate(c, CARD_ID, { food: 2 })
    },
  }],
} satisfies CardImpl

export const F048_GoldenRose = defineMinorCard({
  meta: {
    id: "F048_GoldenRose",
    name: "Golden Rose",
    deck: "F",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: ["From now on, you get a discount of up to 2 <FOOD> on all Occupation costs and Minor Improvements costing <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "1 planted Field",
    implemented: true,
  },
  impl: cardImpl,
})

export const F048_GoldenRose_impl = F048_GoldenRose.impl
