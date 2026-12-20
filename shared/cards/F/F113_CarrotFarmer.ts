import { defineOccupationCard } from '../card-source'

export const F113_CarrotFarmer = defineOccupationCard({
  meta: {
    id: "F113_CarrotFarmer",
    name: "Carrot Farmer",
    deck: "F",
    number: 113,
    category: "CROP_PROVIDER",
    desc: ["Place 3 <VEGETABLE> on this card. Each time you use the __Farmland__ action space, you can buy one of these <VEGETABLE> for 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
