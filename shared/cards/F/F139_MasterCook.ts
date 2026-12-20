import { defineOccupationCard } from '../card-source'

export const F139_MasterCook = defineOccupationCard({
  meta: {
    id: "F139_MasterCook",
    name: "Master Cook",
    deck: "F",
    number: 139,
    category: "FOOD_PROVIDER",
    desc: ["Once per Round, you can skip placing your first Person. If you do, you immediately get 2 <FOOD>. (You can place that Person later as normal.)"],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
