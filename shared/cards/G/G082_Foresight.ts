import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import type { CardCostCandidate } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'

const CARD_ID = 'G082_Foresight'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const discounts = (candidate: CardCostCandidate, n: number): CardCostCandidate[] => {
  if (!n) return [candidate]
  const result = materials.flatMap(key => {
    const next = PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, { [key]: 1 })
    return next ? discounts(next, n - 1) : []
  })
  return result.length ? result : [candidate]
}

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeCosts'], cardCostCandidateMandatory: true,
      deriveCardCostCandidate: ({ player }, candidate) => {
        if (isCardFlagged(player, CARD_ID) || candidate.sources.includes(CARD_ID)) return null
        return discounts(candidate, 2).filter(c => c !== candidate)
      },
    },
    {
      id: CARD_ID + '-consume', cardIds: [CARD_ID], actions: ['pay'], phases: ['immediatelyAfter'], mandatory: true,
      handler: ({ actionContext, player }) =>
        (actionContext?.improvementKind === 'minor' || actionContext?.improvementKind === 'major') && !isCardFlagged(player, CARD_ID)
        ? { sourceCard: CARD_ID, flow: { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } } }
        : undefined,
    },
  ],
} satisfies CardImpl

export const G082_Foresight = defineMinorCard({
  meta: {
    id: "G082_Foresight",
    name: "Foresight",
    deck: "G",
    number: 82,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["The next Improvement you play costs 2 Building Resources of your choice less."],
    cost: {},
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G082_Foresight_impl = G082_Foresight.impl
