import { defineOccupationCard } from '../card-source'

export const F108_BeeKeeper = defineOccupationCard({
  meta: {
    id: "F108_BeeKeeper",
    name: "Bee Keeper",
    deck: "F",
    number: 108,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, immediately build 1 Stable at no cost, placed on its side. That Stable cannot hold Animals, but gives you 1 <FOOD> at the start of each Harvest."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
