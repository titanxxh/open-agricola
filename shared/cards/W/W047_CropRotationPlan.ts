import { defineMinorCard } from '../card-source'

export const W047_CropRotationPlan = defineMinorCard({
  meta: {
    id: "W047_CropRotationPlan",
    name: "Crop Rotation Plan",
    deck: "W",
    number: 47,
    category: "POINTS_PROVIDER",
    desc: ["At the start of each Harvest, if you have a level-4 Fruit Tree, a <VEGETABLE> <FIELD>, and a <GRAIN> <FIELD>, you get 1 <SCORE>."],
    cost: { food: 1 },
    extraVp: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
