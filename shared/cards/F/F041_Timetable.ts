import { defineMinorCard } from '../card-source'

export const F041_Timetable = defineMinorCard({
  meta: {
    id: "F041_Timetable",
    name: "Timetable",
    deck: "F",
    number: 41,
    category: "GOODS_PROVIDER",
    desc: ["Place 1 Building Resource of each type from the general supply on this card. You can use these Building Resources to pay for Minor Improvements."],
    cost: {},
    prerequisite: "1 Major Improvement",
    implemented: false,
  },
})
