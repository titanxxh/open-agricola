import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { constructUnitDiscountTrade } from '../helpers/construct-cost'
import { PaymentSolver } from '../../actions/payment'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'G078_Dormer'

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).some(f => f.stacks.some(s => s.kind === 'vegetable' && s.remaining > 0)),
  listeners: [{
    id: CARD_ID + '-room', cardIds: [CARD_ID], actions: ['construct'], phases: ['computeCosts'],
    handler: () => ({ trades: [constructUnitDiscountTrade(CARD_ID, { reed: 1 })] }),
  }, {
    id: CARD_ID + '-house', cardIds: [CARD_ID], actions: ['renovate-house'], phases: ['computeCosts'],
    handler: () => ({ bonuses: [{ optional: true, discount: { reed: 1 }, sources: [CARD_ID] }] }),
  }, {
    id: CARD_ID + '-card', cardIds: [CARD_ID], actions: ['improvement'], phases: ['computeCosts'],
    deriveCardCostCandidate: (_, candidate) => candidate.sources.includes(CARD_ID)
      ? null : PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, { reed: 1 }),
  }],
} satisfies CardImpl

export const G078_Dormer = defineMinorCard({
  meta: {
    id: "G078_Dormer",
    name: "Dormer",
    deck: "G",
    number: 78,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you renovate your House, build a Room, or play an Improvement, you can pay 1 <REED> less."],
    cost: {},
    vp: 1,
    prerequisite: "1 Vegetable Field",
    implemented: true,
  },
  impl: cardImpl,
})

export const G078_Dormer_impl = G078_Dormer.impl
