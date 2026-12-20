import { defineOccupationCard } from '../card-source'

export const G108_RentKeeper = defineOccupationCard({
  meta: {
    id: "G108_RentKeeper",
    name: "Rent Keeper",
    deck: "G",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["Once any player (including you) lives in a Stone House, place 2 <FOOD> on each remaining Round space. At the start of these Rounds, you get the <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
