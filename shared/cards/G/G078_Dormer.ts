import { defineMinorCard } from '../card-source'

export const G078_Dormer = defineMinorCard({
  meta: {
    id: "G078_Dormer",
    name: "Dormer",
    deck: "G",
    number: 78,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you renovate your House, build a Room, or play an Improvement, you can pay 1 <REED> less."],
    cost: {},
    vp: 1,
    prerequisite: "1 Vegetable Field",
    implemented: false,
  },
})
