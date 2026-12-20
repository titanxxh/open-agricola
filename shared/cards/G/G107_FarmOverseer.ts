import { defineOccupationCard } from '../card-source'

export const G107_FarmOverseer = defineOccupationCard({
  meta: {
    id: "G107_FarmOverseer",
    name: "Farm Overseer",
    deck: "G",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["Each time you plow at least 1 Field, you get 1 <FOOD> per Stable on your Farm. Each time you build at least 1 Stable, you get 1 <FOOD> per Field tile on your Farm."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
