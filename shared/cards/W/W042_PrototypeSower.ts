import { defineMinorCard } from '../card-source'

export const W042_PrototypeSower = defineMinorCard({
  meta: {
    id: "W042_PrototypeSower",
    name: "Prototype Sower",
    deck: "W",
    number: 42,
    category: "CROP_PROVIDER",
    desc: ["Each time you use an unconditional __Sow__ action to plant <VEGETABLE>, place 1 <FRUIT> from the general supply on the next Round space. At the start of that Round, you get the <FRUIT>."],
    cost: { wood: 1 },
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    requiresIrrigation: true,
    implemented: false,
  },
})
