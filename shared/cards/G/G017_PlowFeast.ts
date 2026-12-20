import { defineMinorCard } from '../card-source'

export const G017_PlowFeast = defineMinorCard({
  meta: {
    id: "G017_PlowFeast",
    name: "Plow Feast",
    deck: "G",
    number: 17,
    category: "FARM_PLANNER",
    desc: ["When you play this card, each player can immediately pay 2 <FOOD> to plow 1 <FIELD>, placing one of the <FOOD> paid on the __Grain Seeds__ action space."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
