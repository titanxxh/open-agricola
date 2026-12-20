import { defineMinorCard } from '../card-source'

export const H078_ReedKnife = defineMinorCard({
  meta: {
    id: "H078_ReedKnife",
    name: "Reed Knife",
    deck: "H",
    number: 78,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you pay or discard at least 2 <REED>, place 1 <FOOD>, 1 <FOOD>, and 1 <REED> on the next 3 Round spaces (in that order). At the start of these Rounds, you get the Good."],
    cost: { wood: 1 },
    implemented: false,
  },
})
