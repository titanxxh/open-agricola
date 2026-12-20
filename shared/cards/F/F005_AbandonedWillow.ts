import { defineMinorCard } from '../card-source'

export const F005_AbandonedWillow = defineMinorCard({
  meta: {
    id: "F005_AbandonedWillow",
    name: "Abandoned Willow",
    deck: "F",
    number: 5,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately return 1 empty <FIELD> to the general supply and get 4 <WOOD>."],
    cost: {},
    prerequisite: "1 empty Field",
    passing: true,
    implemented: false,
  },
})
