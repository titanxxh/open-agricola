import { defineMinorCard } from '../card-source'

export const H074_Spinney = defineMinorCard({
  meta: {
    id: "H074_Spinney",
    name: "Spinney",
    deck: "H",
    number: 74,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time before another player uses the __Forest__ accumulation space, you get 1 <WOOD> from that space."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
