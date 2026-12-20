import { defineMinorCard } from '../card-source'

export const G035_Honeymoon = defineMinorCard({
  meta: {
    id: "G035_Honeymoon",
    name: "Honeymoon",
    deck: "G",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["In Round 14, you cannot place 2 of your People."],
    cost: { food: 2 },
    vp: 5,
    prerequisite: "Play in Round 13 or before",
    implemented: false,
  },
})
