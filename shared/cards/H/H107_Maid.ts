import { defineOccupationCard } from '../card-source'

export const H107_Maid = defineOccupationCard({
  meta: {
    id: "H107_Maid",
    name: "Maid",
    deck: "H",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["You do not need to pay an Occupation cost to play this card. Once your House is no longer made of <WOOD>, at the start of each Round, you get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
