import { defineOccupationCard } from '../card-source'

export const H139_BreadSeller = defineOccupationCard({
  meta: {
    id: "H139_BreadSeller",
    name: "Bread Seller",
    deck: "H",
    number: 139,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you can immediately sell exactly 1 <GRAIN> for 5 <FOOD>. Each time any player (including you) takes a __Bake Bread__ action, you get 1 <FOOD> per Bread."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
