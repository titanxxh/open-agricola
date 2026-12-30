import { defineMinorCard } from '../card-source'

export const W024_ClayHeap = defineMinorCard({
  meta: {
    id: "W024_ClayHeap",
    name: "Clay Heap",
    deck: "W",
    number: 24,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use the __Irrigation__ action space, you get 1 <CLAY> for each Canal that you build during that action (instead of 1 <CLAY> total)."],
    cost: { wood: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
