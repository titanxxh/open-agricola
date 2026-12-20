import { defineOccupationCard } from '../card-source'

export const H109_ElderlyPerson = defineOccupationCard({
  meta: {
    id: "H109_ElderlyPerson",
    name: "Elderly Person",
    deck: "H",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["Immediately place 2 <FOOD> here. You can take it at any time. After each Returning Home Phase, you can spend 1 <FOOD> from here to take a __Fishing__ or __Bake Bread__ action."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
