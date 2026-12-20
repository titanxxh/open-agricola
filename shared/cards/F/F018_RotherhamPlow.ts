import { defineMinorCard } from '../card-source'

export const F018_RotherhamPlow = defineMinorCard({
  meta: {
    id: "F018_RotherhamPlow",
    name: "Rotherham Plow",
    deck: "F",
    number: 18,
    category: "FARM_PLANNER",
    desc: ["Each time you use the __Farmland__ action space, you can plow 1 additional <FIELD> if you place it such that it is neither orthogonally nor diagonally adjacent to the first."],
    cost: { wood: 2 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    implemented: false,
  },
})
