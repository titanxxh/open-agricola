import { defineOccupationCard } from '../card-source'

export const H087_HouseDecorator = defineOccupationCard({
  meta: {
    id: "H087_HouseDecorator",
    name: "House Decorator",
    deck: "H",
    number: 87,
    category: "FARM_PLANNER",
    desc: ["Immediately after each time you renovate, you can add exactly one Room to your House, paying 3 Building Resources of your choice less."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
