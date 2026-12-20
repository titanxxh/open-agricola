import { defineOccupationCard } from '../card-source'

export const G154_SealTrainer = defineOccupationCard({
  meta: {
    id: "G154_SealTrainer",
    name: "Seal Trainer",
    deck: "G",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use __Fishing__, you can place the <FOOD> here. You can remove it at any time. Each time you use __Traveling Players__, you can buy 2 <SCORE> for 1 of that <FOOD>."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
