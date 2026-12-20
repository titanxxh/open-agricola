import { defineMinorCard } from '../card-source'

export const F008_WateringCan = defineMinorCard({
  meta: {
    id: "F008_WateringCan",
    name: "Watering Can",
    deck: "F",
    number: 8,
    category: "CROP_PROVIDER",
    desc: ["Immediately add 1 <GRAIN>/<VEGETABLE> from the general supply to each of your <FIELD> containing <GRAIN>/<VEGETABLE>."],
    cost: { food: 1 },
    passing: true,
    implemented: false,
  },
})
