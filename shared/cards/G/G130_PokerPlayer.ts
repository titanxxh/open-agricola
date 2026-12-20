import { defineOccupationCard } from '../card-source'

export const G130_PokerPlayer = defineOccupationCard({
  meta: {
    id: "G130_PokerPlayer",
    name: "Poker Player",
    deck: "G",
    number: 130,
    category: "ACTIONS_BOOSTER",
    desc: ["If this is your first Occupation, during scoring, you get 9/6/5/3 <SCORE> if you have 7 Occupations in play by the end of Round 8/10/12/14."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: false,
  },
})
