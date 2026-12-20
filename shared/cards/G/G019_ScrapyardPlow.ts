import { defineMinorCard } from '../card-source'

export const G019_ScrapyardPlow = defineMinorCard({
  meta: {
    id: "G019_ScrapyardPlow",
    name: "Scrapyard Plow",
    deck: "G",
    number: 19,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farmland__ or __Cultivation__ action space, you can remove 1 Minor Improvement in your hand from play to plow 1 additional <FIELD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
