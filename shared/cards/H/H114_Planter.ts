import { defineOccupationCard } from '../card-source'

export const H114_Planter = defineOccupationCard({
  meta: {
    id: "H114_Planter",
    name: "Planter",
    deck: "H",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["You can immediately sow each <GRAIN> that you obtain outside the Field Phase."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
