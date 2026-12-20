import { defineOccupationCard } from '../card-source'

export const G109_FarmWorker = defineOccupationCard({
  meta: {
    id: "G109_FarmWorker",
    name: "Farm Worker",
    deck: "G",
    number: 109,
    category: "FOOD_PROVIDER",
    desc: ["For each <FIELD> that you plow, you can use this card to turn exactly 1 Building Resource into 3 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
