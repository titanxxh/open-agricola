import { defineMinorCard } from '../card-source'

export const F073_Bathroom = defineMinorCard({
  meta: {
    id: "F073_Bathroom",
    name: "Bathroom",
    deck: "F",
    number: 73,
    category: "CROP_PROVIDER",
    desc: ["Place Crops that you turn into <FOOD> on this card. Each time you sow, you can add 1 matching Crop from this card to the <FIELD>. During scoring, disregard any Crops on this card."],
    cost: {},
    prerequisite: "1 Field tile",
    implemented: false,
  },
})
