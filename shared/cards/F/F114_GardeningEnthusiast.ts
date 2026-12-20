import { defineOccupationCard } from '../card-source'

export const F114_GardeningEnthusiast = defineOccupationCard({
  meta: {
    id: "F114_GardeningEnthusiast",
    name: "Gardening Enthusiast",
    deck: "F",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <GRAIN> and 1 <VEGETABLE>. Before scoring, you must return those 2 Crops from your supply or get 1 negative <SCORE> per Crop you cannot return."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
