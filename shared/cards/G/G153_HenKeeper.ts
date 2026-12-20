import { defineOccupationCard } from '../card-source'

export const G153_HenKeeper = defineOccupationCard({
  meta: {
    id: "G153_HenKeeper",
    name: "Hen Keeper",
    deck: "G",
    number: 153,
    category: "POINTS_PROVIDER",
    desc: ["You can place each <GRAIN> that you harvest on this card. You cannot remove it but it still counts. During scoring, you get 1/2/3 <SCORE> for 2/4/6 <GRAIN> on this card."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: false,
  },
})
