import { defineMinorCard } from '../card-source'
import { getPlacedAnimalsByType } from '../../domain/animal-zones'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H059_MilkingShed'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onStartHarvestFieldPhase: state => {
      const farms = state.players.map(player => getPlacedAnimalsByType(player, state))
      const sheep = farms.reduce((sum, animals) => sum + animals.sheep, 0)
      const cattle = farms.reduce((sum, animals) => sum + animals.cattle, 0)
      const food = Math.floor(sheep / 5) + Math.floor(cattle / 3)
      return food > 0 ? gainLeaf(CARD_ID, { food }) : undefined
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H059_MilkingShed = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Milking Shed",
    deck: "H",
    number: 59,
    category: "FOOD_PROVIDER",
    desc: ["At the start of the Field Phase of each Harvest, you get 1 <FOOD> for each 5th <SHEEP> and for each 3rd <CATTLE> in play (on all Farms combined)."],
    cost: { clay: 1, stone: 2 },
    vp: 2,
  },
  impl: cardImpl,
})

export const H059_MilkingShed_impl = H059_MilkingShed.impl
