import { defineOccupationCard } from '../card-source'
import { cowboyImpl } from '../helpers/cowboy'

export const F148_Cowboy = defineOccupationCard({
  meta: {
    id: "F148_Cowboy",
    name: "Cowboy",
    deck: "F",
    number: 148,
    category: "FARM_PLANNER",
    desc: ["You can use the Animal accumulation spaces even if they are occupied to get 1 Animal of that type. You can keep 2 Animals of the same type on exactly 1 unused Farmyard space."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cowboyImpl('F148_Cowboy'),
})
