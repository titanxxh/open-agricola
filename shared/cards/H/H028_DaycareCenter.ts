import { defineMinorCard } from '../card-source'

export const H028_DaycareCenter = defineMinorCard({
  meta: {
    id: "H028_DaycareCenter",
    name: "Daycare Center",
    deck: "H",
    number: 28,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time after you use the __Wish for Children__ action space when a __Lessons__ action space is unoccupied, you can use the latter without paying an Occupation cost if you place 1 <WOOD> on it."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    implemented: false,
  },
})
