import { defineMinorCard } from '../card-source'

export const G048_CoarseGrain = defineMinorCard({
  meta: {
    id: "G048_CoarseGrain",
    name: "Coarse Grain",
    deck: "G",
    number: 48,
    category: "FOOD_PROVIDER",
    desc: [
      "Place the paid Resources in the box below – this is your conversion rate (so, either 2 <WOOD> for 3 <FOOD> or 2 <CLAY> for 3 <FOOD>).",
      "At any time:",
      "the paid Resources <ARROW> 3 <FOOD>",
    ],
    altCosts: [{ wood: 2 }, { clay: 2 }],
    vp: 1,
    prerequisite: "1 Grain",
    implemented: false,
  },
})
