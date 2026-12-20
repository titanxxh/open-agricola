import { defineOccupationCard } from '../card-source'

export const H146_TopPerformer = defineOccupationCard({
  meta: {
    id: "H146_TopPerformer",
    name: "Top Performer",
    deck: "H",
    number: 146,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately before the start of each Work Phase, you must place a Person on an accumulation space with the most Building Resources at that time."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
