import { collectCardsAs } from '../helpers/card-type'
import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import type { CardCostCandidate, PlayerState } from '../../contract/types'

const CARD_ID = 'F156_Prosecutor'

const materials = ['wood', 'clay', 'reed', 'stone'] as const

const discounts = (candidate: CardCostCandidate, n: number): CardCostCandidate[] => {
  if (!n) return [candidate]
  const result = materials.flatMap(key => {
    const next = PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, { [key]: 1 })
    return next ? discounts(next, n - 1) : []
  })
  return result.length ? result : [candidate]
}

const count = (p: PlayerState) => new Set([...collectCardsAs(p, 'major'), ...collectCardsAs(p, 'minor')]).size

const cardImpl = {
  listeners: [{
    id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['improvement'],
    phases: ['computeCosts'], cardCostCandidateMandatory: true,
    deriveCardCostCandidate: ({ state, player }, candidate) => {
      const own = count(player)
      const ahead = state.players.filter(p => count(p) > own).length
      if (ahead < 2 || candidate.sources.includes(CARD_ID)) return null
      return discounts(candidate, Math.min(ahead - 1, 3)).filter(c => c !== candidate)
    },
  }],
} satisfies CardImpl

export const F156_Prosecutor = defineOccupationCard({
  meta: {
    id: "F156_Prosecutor",
    name: "Prosecutor",
    deck: "F",
    number: 156,
    category: "GOODS_PROVIDER",
    desc: ["If you have fewer Improvements than 2/3/4+ other players, newly played Improvements cost you 1/2/3 Building Resources of your choice less."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F156_Prosecutor_impl = F156_Prosecutor.impl
