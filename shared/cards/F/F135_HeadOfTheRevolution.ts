import { defineOccupationCard } from '../card-source'

export const F135_HeadOfTheRevolution = defineOccupationCard({
  meta: {
    id: "F135_HeadOfTheRevolution",
    name: "Head of the Revolution",
    deck: "F",
    number: 135,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. The next player to have no unused Farmyard spaces who has them now gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
