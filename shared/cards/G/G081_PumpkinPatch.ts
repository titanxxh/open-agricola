import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import { getLogicalFields } from '../helpers/card-field'
import { cardCountsAs } from '../helpers/card-type'

const CARD_ID = 'G081_PumpkinPatch'

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).some(f => f.stacks.some(s => s.kind === 'vegetable' && s.remaining > 0)),
  listeners: [{
    id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['improvement'],
    phases: ['computeCosts'], cardCostCandidateMandatory: true,
    deriveCardCostCandidate: ({ cardId, player }, candidate) => {
      if (!cardId || !cardCountsAs(cardId, 'major', player) || candidate.sources.includes(CARD_ID)) return null
      return ['wood', 'clay', 'reed', 'stone'].flatMap(key => {
        const next = PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, { [key]: 1 })
        return next ? [next] : []
      })
    },
  }],
} satisfies CardImpl

export const G081_PumpkinPatch = defineMinorCard({
  meta: {
    id: "G081_PumpkinPatch",
    name: "Pumpkin Patch",
    deck: "G",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Major Improvements cost you 1 Building Resource of your choice less."],
    cost: {},
    vp: 1,
    prerequisite: "1 Vegetable Field",
    implemented: true,
  },
  impl: cardImpl,
})

export const G081_PumpkinPatch_impl = G081_PumpkinPatch.impl
