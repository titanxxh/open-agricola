import { defineMinorCard } from '../card-source'

export const G010_BonusRoom = defineMinorCard({
  meta: {
    id: "G010_BonusRoom",
    name: "Bonus Room",
    deck: "G",
    number: 10,
    category: "FARM_PLANNER",
    desc: ["This card provides room for one Person."],
    cost: { wood: 1, reed: 1, clay: 1 },
    prerequisite: "2 Animals, 1 Pasture, 1 planted Field",
    implemented: false,
  },
})
