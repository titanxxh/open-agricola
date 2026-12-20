import { defineMinorCard } from '../card-source'

export const F042_FishingPier = defineMinorCard({
  meta: {
    id: "F042_FishingPier",
    name: "Fishing Pier",
    deck: "F",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time you use the __Fishing__ accumulation space, you can also take 1 Building Resource from any other accumulation space."],
    cost: { wood: 2 },
    vp: 1,
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
