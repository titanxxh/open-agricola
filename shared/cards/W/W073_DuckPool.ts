import { defineMinorCard } from '../card-source'
import { countTileWater } from '../../domain/canals'
import { getFarmyardTilePositions, positionKey } from '../../domain/farmyard-geometry'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'W073_DuckPool'

const ALL_SIDES = 4
const SCORE_PER_POOL = 2

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeBonusScore: (_state, player) => {
      const used = getUsedFarmyardTileKeys(player)
      return SCORE_PER_POOL * getFarmyardTilePositions(player)
        .filter(tile => !used.has(positionKey(tile)) && countTileWater(player, tile) === ALL_SIDES).length
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W073_DuckPool = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Duck Pool",
    deck: "W",
    number: 73,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 2 <SCORE> for each unused Farmyard space that is next to 4 Canals. (You still get negative <SCORE> for these unused spaces.)"],
    cost: { clay: 1 },
    extraVp: true,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W073_DuckPool_impl = W073_DuckPool.impl
