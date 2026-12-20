import { defineMinorCard } from '../card-source'

export const H077_FoldingShovel = defineMinorCard({
  meta: {
    id: "H077_FoldingShovel",
    name: "Folding Shovel",
    deck: "H",
    number: 77,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately place 1 <CLAY> here per Major Improvement and Occupation that you have. Immediately, and each time you use a <WOOD> accumulation space, you get 1 <CLAY> from here."],
    cost: { wood: 1 },
    implemented: false,
  },
})
