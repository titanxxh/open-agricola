import { defineOccupationCard } from '../card-source'

export const H111_MasterBaker = defineOccupationCard({
  meta: {
    id: "H111_MasterBaker",
    name: "Master Baker",
    deck: "H",
    number: 111,
    category: "FOOD_PROVIDER",
    desc: ["Each time before you use the __Grain Utilization__ action space, you get 1 <GRAIN>. Each time another player bakes Bread, you can also take a __Bake Bread__ action."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
