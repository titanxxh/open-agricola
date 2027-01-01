import { defineMinorCard } from '../card-source'
import { countPastureWater } from '../../domain/canals'
import type { CardImpl } from '../registry'

const CARD_ID = 'W015_FieldTrough'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computePastureCapacityModifiers: player => [{
      sourceCard: CARD_ID,
      kind: 'additive',
      appliesTo: ({ pasture }) => countPastureWater(player, pasture.tiles ?? []) > 0,
      apply: capacity => capacity + 1,
    }],
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W015_FieldTrough = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Field Trough",
    deck: "W",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Each Pasture with access to water can hold 1 additional Animal."],
    cost: {},
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W015_FieldTrough_impl = W015_FieldTrough.impl
