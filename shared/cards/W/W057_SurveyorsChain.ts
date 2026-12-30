import { defineMinorCard } from '../card-source'

export const W057_SurveyorsChain = defineMinorCard({
  meta: {
    id: "W057_SurveyorsChain",
    name: "Surveyor's Chain",
    deck: "W",
    number: 57,
    category: "FARM_PLANNER",
    desc: ["Your <FIELD> tiles no longer need to be adjacent if they have access to water. During scoring, you get 1 <SCORE> for each separate group of <FIELD> tiles."],
    cost: { clay: 1 },
    extraVp: true,
    prerequisite: "1 Field tile",
    requiresIrrigation: true,
    implemented: false,
  },
})
