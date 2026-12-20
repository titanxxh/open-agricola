import { defineOccupationCard } from '../card-source'

export const G129_Drunkard = defineOccupationCard({
  meta: {
    id: "G129_Drunkard",
    name: "Drunkard",
    deck: "G",
    number: 129,
    category: "ACTIONS_BOOSTER",
    desc: ["At the start of each Round, you can pay 1 <FOOD>. If you do, at the end of that Round's Work Phase, you can use an unoccupied action space with your Person from __Grain Seeds__."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
