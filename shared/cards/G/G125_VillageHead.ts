import { defineOccupationCard } from '../card-source'

export const G125_VillageHead = defineOccupationCard({
  meta: {
    id: "G125_VillageHead",
    name: "Village Head",
    deck: "G",
    number: 125,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Once per your Turn, you can remove 1 card in your hand from play to get 1 Building Resource of your choice."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
