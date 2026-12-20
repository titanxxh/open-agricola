import { defineOccupationCard } from '../card-source'

export const H088_FenceOverseer = defineOccupationCard({
  meta: {
    id: "H088_FenceOverseer",
    name: "Fence Overseer",
    deck: "H",
    number: 88,
    category: "FARM_PLANNER",
    desc: ["Once per Round, you can pay 1 <FOOD> to <FENCE> a <STABLE> that you built that Round as a 1-space Pasture (according to the <FENCE> building rules) without paying <WOOD> for the <FENCE>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
