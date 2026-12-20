import { defineOccupationCard } from '../card-source'

export const G132_MeticulousMen = defineOccupationCard({
  meta: {
    id: "G132_MeticulousMen",
    name: "Meticulous Men",
    deck: "G",
    number: 132,
    category: "POINTS_PROVIDER",
    desc: ["Place 8 <FOOD> on this card, of which you get one each time you take exactly 2 accumulated Goods with a Person. During scoring, you get 2 <SCORE> if this card is empty."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
