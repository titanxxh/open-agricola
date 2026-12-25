import { defineMinorCard } from '../card-source'
import { buildRenovationPlan } from '../../actions/effects/renovation'
import { getLogicalFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'F013_FlatHill'

const cardImpl = {
  prerequisiteCheck: player => getLogicalFields(player).filter(field => field.stacks.length > 0).length >= 4
    && buildRenovationPlan(player, 'clay') !== null,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'leaf',
      actionId: 'renovate-house',
      sourceCard: CARD_ID,
      params: { selectedOption: 'clay' },
      actionContext: { exactCost: {} },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F013_FlatHill = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Flat Hill",
    deck: "F",
    number: 13,
    category: "FARM_PLANNER",
    desc: ["When you play this card, immediately renovate from <WOOD> to <CLAY> at no cost."],
    cost: {},
    prerequisite: "4 planted Fields",
  },
  impl: cardImpl,
})

export const F013_FlatHill_impl = F013_FlatHill.impl
