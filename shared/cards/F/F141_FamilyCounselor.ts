import { defineOccupationCard } from '../card-source'

export const F141_FamilyCounselor = defineOccupationCard({
  meta: {
    id: "F141_FamilyCounselor",
    name: "Family Counselor",
    deck: "F",
    number: 141,
    category: "CROP_PROVIDER",
    desc: ["At the end of each Work Phase, if all 2/3/4+ of your Adults are on either the 2 left, 3 middle, or 4 rightmost columns of the game board, you get 1 <FOOD>/<GRAIN>/<VEGETABLE>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
