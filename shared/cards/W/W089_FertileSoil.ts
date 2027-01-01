import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'W089_FertileSoil'

const cardImpl = {
  effect: { id: CARD_ID, getRuleContributions: () => ({ fieldTileRules: { dryTilesSowable: true } }) },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W089_FertileSoil = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fertile Soil",
    deck: "W",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["Your <FIELD> tiles no longer require access to water for you to sow in them."],
    cost: {},
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W089_FertileSoil_impl = W089_FertileSoil.impl
