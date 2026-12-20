import { defineMinorCard } from '../card-source'

export const H079_SurfaceMine = defineMinorCard({
  meta: {
    id: "H079_SurfaceMine",
    name: "Surface Mine",
    deck: "H",
    number: 79,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you also get 3 <STONE>."],
    cost: {},
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    implemented: false,
  },
})
