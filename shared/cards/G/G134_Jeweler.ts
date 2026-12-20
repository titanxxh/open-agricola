import { defineOccupationCard } from '../card-source'

export const G134_Jeweler = defineOccupationCard({
  meta: {
    id: "G134_Jeweler",
    name: "Jeweler",
    deck: "G",
    number: 134,
    category: "POINTS_PROVIDER",
    desc: ["In the Field Phase of each Harvest, you can use this card to exchange exactly 2 <STONE> for 1 <SCORE> and 3 <FOOD>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
