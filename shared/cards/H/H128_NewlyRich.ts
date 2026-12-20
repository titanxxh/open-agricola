import { defineOccupationCard } from '../card-source'

export const H128_NewlyRich = defineOccupationCard({
  meta: {
    id: "H128_NewlyRich",
    name: "Newly Rich",
    deck: "H",
    number: 128,
    category: "FARM_PLANNER",
    desc: ["If your House has exactly 2 Rooms, immediately renovate it without paying any Building Resources and get 1 <VEGETABLE>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
