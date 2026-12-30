import { defineMinorCard } from '../card-source'

export const W122_HarvestFestival = defineMinorCard({
  meta: {
    id: "W122_HarvestFestival",
    name: "Harvest Festival",
    deck: "W",
    number: 122,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Harvest, you can pay 1 <CIDER> to get 1 Guest token."],
    cost: {},
    prerequisite: "1 Major Improvement",
    requiresIrrigation: true,
    implemented: false,
  },
})
