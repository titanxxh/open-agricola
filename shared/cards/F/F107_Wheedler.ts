import { defineOccupationCard } from '../card-source'

export const F107_Wheedler = defineOccupationCard({
  meta: {
    id: "F107_Wheedler",
    name: "Wheedler",
    deck: "F",
    number: 107,
    category: "FOOD_PROVIDER",
    desc: ["Each time you get <FOOD> from an action space, you get 1 additional <FOOD>. This does not apply to <FOOD> gained from other sources."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
