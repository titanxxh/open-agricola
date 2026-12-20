import { defineMinorCard } from '../card-source'

export const G015_UndergroundShed = defineMinorCard({
  meta: {
    id: "G015_UndergroundShed",
    name: "Underground Shed",
    deck: "G",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Immediately return the Well Major Improvement (and any remaining <FOOD> from it). If you do, you can build up to 4 <STABLE> at no cost."],
    cost: { wood: 1 },
    implemented: false,
  },
})
