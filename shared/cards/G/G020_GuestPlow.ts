import { defineMinorCard } from '../card-source'

export const G020_GuestPlow = defineMinorCard({
  meta: {
    id: "G020_GuestPlow",
    name: "Guest Plow",
    deck: "G",
    number: 20,
    category: "FARM_PLANNER",
    desc: ["As long as you have more Rooms than People, each time you use the __Farmland__ or __Cultivation__ action space, you can plow 1 additional <FIELD>."],
    cost: { wood: 1 },
    implemented: false,
  },
})
