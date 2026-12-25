import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { PaymentSolver } from '../../actions/payment'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { getAvailableMajorImprovementIds } from '../major/supply'
import { getCardDefinitionById } from '../helpers/card-type'

const CARD_ID = 'H027_BakingTray'

const isOven = (id: string) => getCardDefinitionById(id)?.ovenIdentity

const cardImpl = {
  listeners: [
    {
      id: CARD_ID + '-offer', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeChoiceCandidates'], requiresTrueAction: true,
      handler: ctx => {
        const types = readImprovementTypes(ctx)
        if (types.length !== 1 || types[0] !== 'minor') return
        return {
          sourceCard: CARD_ID,
          extraOptions: getAvailableMajorImprovementIds(ctx.state).filter(isOven)
            .map(id => ({ value: id, labelKey: 'improvements.' + id + '.name', sourceCard: CARD_ID })),
        }
      },
    },
    {
      id: CARD_ID + '-discount', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeCosts'], cardCostCandidateMandatory: true,
      deriveCardCostCandidate: ({ cardId }, candidate) => {
        if (!cardId || !isOven(cardId) || candidate.sources.includes(CARD_ID)) return null
        return ['wood', 'clay', 'reed', 'stone'].flatMap(key => {
          const next = PaymentSolver.discountCardCostCandidate(candidate, CARD_ID, { [key]: 1 })
          return next ? [next] : []
        })
      },
    },
  ],
} satisfies CardImpl

export const H027_BakingTray = defineMinorCard({
  meta: {
    id: "H027_BakingTray",
    name: "Baking Tray",
    deck: "H",
    number: 27,
    category: "ACTIONS_BOOSTER",
    desc: ["You can build all Ovens by taking __Minor Improvement__ actions and they each cost you 1 Building Resource of your choice less."],
    cost: { wood: 1 },
    implemented: true,
  },
  impl: cardImpl,
})

export const H027_BakingTray_impl = H027_BakingTray.impl
