import { defineMinorCard } from '../card-source'

export const H015_WebSaw = defineMinorCard({
  meta: {
    id: "H015_WebSaw",
    name: "Web Saw",
    deck: "H",
    number: 15,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farm Expansion__ action space, additionally or alternatively, you can build both 1 <WOOD> Room and 1 <STABLE> for a total of 5 <WOOD> and 1 <REED>."],
    cost: { wood: 1 },
    prerequisite: "Still in Wooden House",
    implemented: false,
  },
})
