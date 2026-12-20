import { defineMinorCard } from '../card-source'

export const H072_PlanterBox = defineMinorCard({
  meta: {
    id: "H072_PlanterBox",
    name: "Planter Box",
    deck: "H",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Each time you sow, place an additional 1 <VEGETABLE>/2 <GRAIN> in each newly planted <VEGETABLE>/<GRAIN> <FIELD> that is orthogonally adjacent to your House."],
    cost: { wood: 1 },
    implemented: false,
  },
})
