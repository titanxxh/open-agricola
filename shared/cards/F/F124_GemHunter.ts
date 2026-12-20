import { defineOccupationCard } from '../card-source'

export const F124_GemHunter = defineOccupationCard({
  meta: {
    id: "F124_GemHunter",
    name: "Gem Hunter",
    deck: "F",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you take <CLAY> from an accumulation space, you also get 1 <STONE>. If you took less than 3 <CLAY>, you also get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
