import { defineOccupationCard } from '../card-source'

export const H147_BullKeeper = defineOccupationCard({
  meta: {
    id: "H147_BullKeeper",
    name: "Bull Keeper",
    deck: "H",
    number: 147,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You can immediately buy 1 <CATTLE> for 1 <FOOD>. This card provides room for 1 <CATTLE>. At the start of scoring, you can exchange exactly 1 <CATTLE> for 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
