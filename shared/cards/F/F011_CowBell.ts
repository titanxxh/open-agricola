import { defineMinorCard } from '../card-source'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import { getFarmyardTilePositions, positionKey } from '../../domain/farm'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F011_CowBell'
const MAX_CATTLE = 4

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const used = getUsedFarmyardTileKeys(player)
      const unused = getFarmyardTilePositions(player).filter(tile => !used.has(positionKey(tile)))
      unused.forEach((farmPosition, index) => zones.push({
        ...buildFarmyardCardAnimalZone(CARD_ID, {
          capacity: index + unused.length < MAX_CATTLE ? 2 : 1, allowedAnimalType: 'cattle', farmPosition,
        }),
        countsFarmyardSpaceAsUnused: true,
        occupiedZoneLimit: MAX_CATTLE,
      }))
    },
  },
} satisfies CardImpl

export const F011_CowBell = defineMinorCard({
  meta: {
    id: "F011_CowBell",
    name: "Cow Bell",
    deck: "F",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["You can keep up to 2 <CATTLE> in each unused space of your Farmyard board, to a maximum of 4 <CATTLE>. (These spaces are still considered unused.)"],
    cost: { clay: 1 },
    implemented: true,
  },
  impl: cardImpl,
})
