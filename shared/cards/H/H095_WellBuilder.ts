import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { filterAvailableMajorImprovementIds } from '../major/supply'
import { WELL_IDS } from '../helpers/major-copies'

const CARD_ID = 'H095_WellBuilder'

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
          extraOptions: filterAvailableMajorImprovementIds(ctx.state, WELL_IDS)
            .map(id => ({ value: id, labelKey: 'improvements.' + id + '.name', sourceCard: CARD_ID })),
        }
      },
    },
    {
      id: CARD_ID + '-cost', cardIds: [CARD_ID], actions: ['improvement'],
      phases: ['computeCosts'], cardCostCandidateMandatory: true,
      deriveCardCostCandidate: ({ cardId }, candidate) => {
        if (!cardId || !WELL_IDS.includes(cardId) || candidate.sources.includes(CARD_ID)) return null
        if (!Object.values(candidate.resources).some(amount => (amount ?? 0) > 0)) return null
        return { resources: { wood: 1, stone: 1 }, originalFeeIndex: candidate.originalFeeIndex, sources: [CARD_ID] }
      },
    },
  ],
  reaches: WELL_IDS,
} satisfies CardImpl

export const H095_WellBuilder = defineOccupationCard({
  meta: {
    id: "H095_WellBuilder",
    name: "Well Builder",
    deck: "H",
    number: 95,
    category: "ACTIONS_BOOSTER",
    desc: ["You can build the Major Improvement Well even when taking a __Minor Improvement__ action. The Well costs you 1 <STONE> and 1 <WOOD>."],
    cost: {},
    players: "1+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H095_WellBuilder_impl = H095_WellBuilder.impl
