import { defineMinorCard } from '../card-source'

export const G067_GiantScarecrow = defineMinorCard({
  meta: {
    id: "G067_GiantScarecrow",
    name: "Giant Scarecrow",
    deck: "G",
    number: 67,
    category: "CROP_PROVIDER",
    desc: ["Each time you would harvest <GRAIN> from your <FIELD>, leave it there and take a corresponding number of <GRAIN> from the general supply."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
