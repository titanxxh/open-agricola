import { defineMinorCard } from '../card-source'
import { buildFarmyardCardAnimalZone } from '../../domain/animal-zones'
import { countUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import type { CardImpl } from '../registry'

const CARD_ID = 'F011_CowBell'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onComputeAnimalZones: (player, zones) => {
      const capacity = Math.min(4, 2 * countUnusedFarmyardSpaces(player))
      if (capacity > 0) zones.push({
        ...buildFarmyardCardAnimalZone(CARD_ID, { capacity, allowedAnimalType: 'cattle' }),
        countsFarmyardSpaceAsUnused: true,
      })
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
