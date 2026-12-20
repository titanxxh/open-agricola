import { defineOccupationCard } from '../card-source'

export const H100_ChoirBoy = defineOccupationCard({
  meta: {
    id: "H100_ChoirBoy",
    name: "Choir Boy",
    deck: "H",
    number: 100,
    category: "POINTS_PROVIDER",
    desc: ["Play this Occupation in Round 11 or before when you have max. 3 total Building Resources and Crops in your supply. During scoring, you get 1 <SCORE> per Person you have."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
