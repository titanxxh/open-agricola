import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getLogicalFields } from '../helpers/card-field'

const CARD_ID = 'E023_Apiary'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onAllWorkersPlaced: (_state, player) => {
    if (getLogicalFields(player).length === 0) return
    return {
      type: 'seq',
      optional: true,
      children: [
        { type: 'leaf', actionId: 'sow', actionContext: { trueAction: false, minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true, maxSeedSelections: 1, fieldsOnly: true, allowedCrops: ['grain', 'vegetable'] }, sourceCard: CARD_ID },
      ],
    }
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E023_Apiary = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Apiary',
    deck: 'E',
    number: 23,
    category: 'ACTIONS_BOOSTER',
    desc: ['At the end of each work phase, you can sow exactly 1 crop on 1 <FIELD>.'],
    cost: {},
    prerequisite: '4 Occupations',
    occupationPrerequisites: { min: 4 },
    evenMoreSet: true,
  },
  impl: cardImpl,
})

export const E023_Apiary_impl = E023_Apiary.impl
