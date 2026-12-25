import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { filterAvailableMajorImprovementIds } from '../major/supply'
import type { CardCostCandidate } from '../../contract/types'
import { getCardDefinitionById } from '../helpers/card-type'
import { WORKSHOP_IDS } from '../helpers/major-copies'

const CARD_ID = 'H131_Manufacturer'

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
      id: CARD_ID + '-offer', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeChoiceCandidates'], requiresTrueAction: true,
      handler: ctx => {
        const types = readImprovementTypes(ctx)
        if (types.length !== 1 || types[0] !== 'minor' || ctx.player.houseType === 'wood') return
        return {
          sourceCard: CARD_ID,
          extraOptions: filterAvailableMajorImprovementIds(ctx.state, WORKSHOP_IDS)
            .map(id => ({ value: id, labelKey: 'improvements.' + id + '.name', sourceCard: CARD_ID })),
        }
      },
    },
    {
      id: CARD_ID + '-cost', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeCosts'], cardCostCandidateMandatory: true,
      deriveCardCostCandidate: ({ player, cardId }, candidate) => {
        if (player.houseType === 'wood' || !cardId || candidate.sources.includes(CARD_ID)) return null
        const def = getCardDefinitionById(cardId)
        if (!WORKSHOP_IDS.includes(cardId) && !def?.joineryIdentity && !def?.potteryIdentity) return null
        return discounts(candidate, 2).filter(c => c !== candidate)
      },
    },
  ],
  reaches: WORKSHOP_IDS,
} satisfies CardImpl

export const H131_Manufacturer = defineOccupationCard({
  meta: {
    id: "H131_Manufacturer",
    name: "Manufacturer",
    deck: "H",
    number: 131,
    category: "ACTIONS_BOOSTER",
    desc: ["Once you live in a <CLAY> or Stone House, each Craft Building costs you 2 Building Resources of your choice less and you can build them via __Minor Improvement__ actions."],
    cost: {},
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H131_Manufacturer_impl = H131_Manufacturer.impl
