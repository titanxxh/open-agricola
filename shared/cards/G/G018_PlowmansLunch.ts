import { defineMinorCard } from '../card-source'

export const G018_PlowmansLunch = defineMinorCard({
  meta: {
    id: "G018_PlowmansLunch",
    name: "Plowman's Lunch",
    deck: "G",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you take a __Bake Bread__ action, you can pay 1 <FOOD> to plow a <FIELD>."],
    altCosts: [{ vegetable: 1 }, { grain: 2 }],
    vp: 1,
    implemented: false,
  },
})
