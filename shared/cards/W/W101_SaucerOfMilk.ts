import { defineMinorCard } from '../card-source'

export const W101_SaucerOfMilk = defineMinorCard({
  meta: {
    id: "W101_SaucerOfMilk",
    name: "Saucer of Milk",
    deck: "W",
    number: 101,
    category: "POINTS_PROVIDER",
    desc: ["At the end of each Harvest, you must pay 2 <FOOD> to get 1 <SCORE> or pass this card to the player on your left, who must place it in front of them."],
    cost: {},
    extraVp: true,
    prerequisite: "Cooking Hearth or any Oven",
    requiresIrrigation: true,
    implemented: false,
  },
})
