import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getStableCountForCards } from '../../domain/stables'
import { PaymentSolver } from '../../actions/payment'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { filterAvailableMajorImprovementIds } from '../major/supply'
import { JOINERY_IDS } from '../helpers/major-copies'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'G050_DovetailJoints'

const cardImpl = {
  prerequisiteCheck: p => getStableCountForCards(p) >= 2,
  effect: { id: CARD_ID, onBuy: () => gainLeaf(CARD_ID, { food: 2 }) },
  listeners: [
    {
      id: CARD_ID + '-offer', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeChoiceCandidates'], requiresTrueAction: true,
      handler: ctx => {
        const types = readImprovementTypes(ctx)
        if (types.length !== 1 || types[0] !== 'minor') return
        return {
          sourceCard: CARD_ID,
          extraOptions: filterAvailableMajorImprovementIds(ctx.state, JOINERY_IDS)
            .map(id => ({ value: id, labelKey: 'improvements.' + id + '.name', sourceCard: CARD_ID })),
        }
      },
    },
    {
      id: CARD_ID + '-free', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeCosts'], cardCostCandidateMandatory: true,
      deriveCardCostCandidate: ({ cardId }, candidate) =>
        cardId && JOINERY_IDS.includes(cardId)
          ? PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, candidate.resources) : null,
    },
  ],
  reaches: JOINERY_IDS,
} satisfies CardImpl

export const G050_DovetailJoints = defineMinorCard({
  meta: {
    id: "G050_DovetailJoints",
    name: "Dovetail Joints",
    deck: "G",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <FOOD>. You can build the Joinery Major Improvement at no cost, even when taking a __Minor Improvement__ action."],
    cost: { wood: 1 },
    prerequisite: "2 Stables",
    implemented: true,
  },
  impl: cardImpl,
})

export const G050_DovetailJoints_impl = G050_DovetailJoints.impl
