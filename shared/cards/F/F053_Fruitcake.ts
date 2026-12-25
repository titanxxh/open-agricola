import { defineMinorCard } from '../card-source'
import { registerHarvestFeedingRequirementModifier } from '../../actions/helpers/harvest-feeding-requirement'
import { readCardExtraData } from '../helpers/card-state'
import type { CardImpl } from '../registry'

const CARD_ID = 'F053_Fruitcake'

registerHarvestFeedingRequirementModifier(CARD_ID, ({ state, player, familySize }) =>
  readCardExtraData(player, CARD_ID, 'feedingPhase') === state.completedFeedingPhases ? -familySize : 0,
)

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: state => ({
      type: 'leaf',
      actionId: 'special-effect',
      sourceCard: CARD_ID,
      params: { kind: 'set-extra-data', key: 'feedingPhase', value: state.completedFeedingPhases },
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const F053_Fruitcake = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Fruitcake",
    deck: "F",
    number: 53,
    category: "FOOD_PROVIDER",
    desc: ["In the Feeding Phase of the next Harvest, your People require 1 <FOOD> less each, including Newborns."],
    cost: { grain: 1 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
  },
  impl: cardImpl,
})

export const F053_Fruitcake_impl = F053_Fruitcake.impl
