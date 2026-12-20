import { defineMinorCard } from '../card-source'

export const H001_ClayHouseExtension = defineMinorCard({
  meta: {
    id: "H001_ClayHouseExtension",
    name: "Clay House Extension",
    deck: "H",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately extend your Clay House by 1 Room. (The Room costs you nothing, but you must pay the cost shown on this card.)"],
    cost: { clay: 4, reed: 1 },
    prerequisite: "Clay House",
    passing: true,
    implemented: false,
  },
})
