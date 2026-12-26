import { defineOccupationCard } from '../card-source'
import { villageFoolImpl } from '../helpers/village-fool'

export const F098_VillageFool = defineOccupationCard({
  meta: {
    id: "F098_VillageFool",
    name: "Village Fool",
    deck: "F",
    number: 98,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Round, you can place 1 card from hand under this, irretrievably. During scoring, you get 1 <SCORE> for each such card except the 3rd, 5th, 7th, and 9th."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: true,
  },
  impl: villageFoolImpl('F098_VillageFool'),
})
