import { defineOccupationCard } from '../card-source'

export const F099_Glutton = defineOccupationCard({
  meta: {
    id: "F099_Glutton",
    name: "Glutton",
    deck: "F",
    number: 99,
    category: "POINTS_PROVIDER",
    desc: ["Immediately after the Feeding Phase of the last Harvest, you can buy up to 6 <SCORE> for 3 <FOOD> each."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
