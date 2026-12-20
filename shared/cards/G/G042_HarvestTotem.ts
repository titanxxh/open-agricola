import { defineMinorCard } from '../card-source'

export const G042_HarvestTotem = defineMinorCard({
  meta: {
    id: "G042_HarvestTotem",
    name: "Harvest Totem",
    deck: "G",
    number: 42,
    category: "GOODS_PROVIDER",
    desc: ["Each time after you play an Occupation, you get 1 <PIG>."],
    cost: { wood: 1 },
    vp: 1,
    prerequisite: "1 Grain Field",
    implemented: false,
  },
})
