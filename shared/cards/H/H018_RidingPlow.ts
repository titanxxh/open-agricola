import { defineMinorCard } from '../card-source'

export const H018_RidingPlow = defineMinorCard({
  meta: {
    id: "H018_RidingPlow",
    name: "Riding Plow",
    deck: "H",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Place 4 <FIELD> tiles on this card. Twice this game, when you use the __Farmland__ or __Cultivation__ action space, you can also plow up to 2 <FIELD> from this card."],
    cost: { wood: 4 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
