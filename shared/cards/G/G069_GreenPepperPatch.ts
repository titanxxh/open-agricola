import { defineMinorCard } from '../card-source'

export const G069_GreenPepperPatch = defineMinorCard({
  meta: {
    id: "G069_GreenPepperPatch",
    name: "Green Pepper Patch",
    deck: "G",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <VEGETABLE>. Each time you sow <VEGETABLE> in it, add 1 additional <VEGETABLE> and get 1 <FOOD>."],
    cost: { wood: 1 },
    implemented: false,
  },
})
