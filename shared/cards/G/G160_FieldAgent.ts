import { defineOccupationCard } from '../card-source'

export const G160_FieldAgent = defineOccupationCard({
  meta: {
    id: "G160_FieldAgent",
    name: "Field Agent",
    deck: "G",
    number: 160,
    category: "CROP_PROVIDER",
    desc: ["Each time after you plow at least 1 <FIELD>, you can pay 2 <FOOD>. If you do, you get your choice of 1 <GRAIN>, 1 <VEGETABLE>, or a __Sow__ action."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
