import { defineOccupationCard } from '../card-source'

export const H122_BrickBuilder = defineOccupationCard({
  meta: {
    id: "H122_BrickBuilder",
    name: "Brick Builder",
    deck: "H",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you have to pay <STONE>, you can replace at most 1 <STONE> with 1 <CLAY>. Each time after you take a __Bake Bread__ action, you get 2 <CLAY>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
