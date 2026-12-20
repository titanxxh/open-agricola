import { defineMinorCard } from '../card-source'

export const G056_WildFruit = defineMinorCard({
  meta: {
    id: "G056_WildFruit",
    name: "Wild Fruit",
    deck: "G",
    number: 56,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, immediately place 3 <FOOD> from the general supply on this card. Each time you get a Crop outside of Harvest, you also get 1 <FOOD> from this card."],
    cost: {},
    vp: 1,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: false,
  },
})
