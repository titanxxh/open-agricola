import { defineMinorCard } from '../card-source'
import { countTileWater } from '../../domain/canals'
import { getFarmyardFields } from '../helpers/card-field'
import type { CardImpl } from '../registry'

const CARD_ID = 'W120_WaterMeadows'

const MIN_WATER = 3
const MAX_SCORE = 3

const cardImpl = {
  prerequisiteCheck: player => getFarmyardFields(player).length >= 2,
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) =>
      Math.min(getFarmyardFields(player).filter(field => countTileWater(player, field) >= MIN_WATER).length, MAX_SCORE),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W120_WaterMeadows = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Water Meadows",
    deck: "W",
    number: 120,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each <FIELD> tile that is next to 3 or 4 Canals, to a maximum of 3 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Field tiles",
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W120_WaterMeadows_impl = W120_WaterMeadows.impl
