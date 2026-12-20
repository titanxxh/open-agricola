import { defineOccupationCard } from '../card-source'

export const F168_Musketeer = defineOccupationCard({
  meta: {
    id: "F168_Musketeer",
    name: "Musketeer",
    deck: "F",
    number: 168,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Mark the intersection between 4 action spaces. At the end of each Work Phase, if 2/3/4 of those spaces are occupied by your People, you get 1 <SHEEP>/<PIG>/<CATTLE>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
