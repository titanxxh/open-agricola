import { defineOccupationCard } from '../card-source'

export const H121_ClayMixer = defineOccupationCard({
  meta: {
    id: "H121_ClayMixer",
    name: "Clay Mixer",
    deck: "H",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use a <CLAY> accumulation space, you get 2 additional <CLAY>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
