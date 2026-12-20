import { defineOccupationCard } from '../card-source'

export const G166_CattleRancher = defineOccupationCard({
  meta: {
    id: "G166_CattleRancher",
    name: "Cattle Rancher",
    deck: "G",
    number: 166,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Each time you use the __Day Laborer__ action space, you can also buy 1 <CATTLE> for 1 <FOOD>. From Round 6 on, the <CATTLE> costs nothing."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
