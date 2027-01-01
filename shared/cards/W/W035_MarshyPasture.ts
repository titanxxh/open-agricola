import { defineMinorCard } from '../card-source'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import { countTileWater } from '../../domain/canals'
import { getFarmyardTilePositions, positionKey } from '../../domain/farmyard-geometry'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'W035_MarshyPasture'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const used = getUsedFarmyardTileKeys(player)
      for (const farmPosition of getFarmyardTilePositions(player)) {
        if (used.has(positionKey(farmPosition)) || countTileWater(player, farmPosition) === 0) continue
        zones.push({
          ...buildFarmyardCardAnimalZone(CARD_ID, { capacity: 1, allowedAnimalType: null, farmPosition }),
          countsFarmyardSpaceAsUnused: true,
        })
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W035_MarshyPasture = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Marshy Pasture",
    deck: "W",
    number: 35,
    category: "FARM_PLANNER",
    desc: ["You can hold 1 Animal in each unused Farmyard space with access to water. (Those Animals still do not breed.)"],
    cost: { wood: 2 },
    vp: 1,
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W035_MarshyPasture_impl = W035_MarshyPasture.impl
