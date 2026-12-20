import { defineMinorCard } from '../card-source'

export const G002_BorrowedPlow = defineMinorCard({
  meta: {
    id: "G002_BorrowedPlow",
    name: "Borrowed Plow",
    deck: "G",
    number: 2,
    category: "FARM_PLANNER",
    desc: ["Immediately pay 1 <WOOD> to the player on your right to plow 2 <FIELD>."],
    cost: { food: 3 },
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    passing: true,
    implemented: false,
  },
})
