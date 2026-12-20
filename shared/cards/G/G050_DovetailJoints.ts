import { defineMinorCard } from '../card-source'

export const G050_DovetailJoints = defineMinorCard({
  meta: {
    id: "G050_DovetailJoints",
    name: "Dovetail Joints",
    deck: "G",
    number: 50,
    category: "FOOD_PROVIDER",
    desc: ["When you play this card, you immediately get 2 <FOOD>. You can build the Joinery Major Improvement at no cost, even when taking a __Minor Improvement__ action."],
    cost: { wood: 1 },
    prerequisite: "2 Stables",
    implemented: false,
  },
})
