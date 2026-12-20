import { defineOccupationCard } from '../card-source'

export const F154_CabbageLover = defineOccupationCard({
  meta: {
    id: "F154_CabbageLover",
    name: "Cabbage Lover",
    deck: "F",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["You immediately get 1 <VEGETABLE>. For each <VEGETABLE> that you turn into <FOOD>, you can place 1 <CLAY> from your supply on this card. During scoring, you get 1 <SCORE> each for up to 5 <CLAY> here."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
