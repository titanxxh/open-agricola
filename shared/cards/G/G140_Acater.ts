import { defineOccupationCard } from '../card-source'

export const G140_Acater = defineOccupationCard({
  meta: {
    id: "G140_Acater",
    name: "Acater",
    deck: "G",
    number: 140,
    category: "FOOD_PROVIDER",
    desc: ["Each time you place <FOOD> from the general supply on a future Round space, you can place 1 additional <FOOD> on that space."],
    cost: {},
    players: "3+",
    implemented: false,
    placesFutureRoundGoods: true,
  },
})
