import { defineMinorCard } from '../card-source'

export const G068_Bounty = defineMinorCard({
  meta: {
    id: "G068_Bounty",
    name: "Bounty",
    deck: "G",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["Each time you play a card with a bonus <SCORE> symbol, you can buy 1 <VEGETABLE> for 1 <FOOD>."],
    cost: { wood: 2 },
    vp: 1,
    implemented: false,
  },
})
