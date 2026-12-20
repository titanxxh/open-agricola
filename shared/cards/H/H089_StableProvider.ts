import { defineOccupationCard } from '../card-source'

export const H089_StableProvider = defineOccupationCard({
  meta: {
    id: "H089_StableProvider",
    name: "Stable Provider",
    deck: "H",
    number: 89,
    category: "FARM_PLANNER",
    desc: ["When you play this card, for each 1-space Pasture that you have, you immediately get your choice of 1 <GRAIN> or 1 <STABLE> that you must build immediately without paying <WOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
