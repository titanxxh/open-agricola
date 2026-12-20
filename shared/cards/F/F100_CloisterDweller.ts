import { defineOccupationCard } from '../card-source'

export const F100_CloisterDweller = defineOccupationCard({
  meta: {
    id: "F100_CloisterDweller",
    name: "Cloister Dweller",
    deck: "F",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each of the 5 columns of your Farmyard that is either all Rooms, all <FIELD>, or all in the same Pasture."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
