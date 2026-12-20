import { defineMinorCard } from '../card-source'

export const F011_CowBell = defineMinorCard({
  meta: {
    id: "F011_CowBell",
    name: "Cow Bell",
    deck: "F",
    number: 11,
    category: "FARM_PLANNER",
    desc: ["You can keep up to 2 <CATTLE> in each unused space of your Farmyard board, to a maximum of 4 <CATTLE>. (These spaces are still considered unused.)"],
    cost: { clay: 1 },
    implemented: false,
  },
})
