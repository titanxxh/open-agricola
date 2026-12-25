import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'

const CARD_ID = 'G011_SelfPasture'

const cardImpl = {
  effect: {
    id: CARD_ID,
    getInvalidAnimals: (_p, _zone, animals) => animals.filter(a => a.type !== 'boar' && a.type !== 'cattle'),
    onComputeAnimalZones: (p, zones) => {
      if (!p.resources.sheep) return
      zones.push({
        id: 'card:' + CARD_ID, cardId: CARD_ID, zoneType: 'card',
        capacity: p.resources.sheep, allowedAnimalType: null,
      })
    },
  },
} satisfies CardImpl

export const G011_SelfPasture = defineMinorCard({
  meta: {
    id: "G011_SelfPasture",
    name: "Self Pasture",
    deck: "G",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["For each <SHEEP> on your Farm, this card can hold 1 <PIG> or 1 <CATTLE>. (This card can hold <PIG> and <CATTLE> at the same time.)"],
    cost: {},
    animalHolder: true,
    implemented: true,
  },
  impl: cardImpl,
})

export const G011_SelfPasture_impl = G011_SelfPasture.impl
