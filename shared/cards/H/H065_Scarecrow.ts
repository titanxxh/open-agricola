import { defineMinorCard } from '../card-source'

export const H065_Scarecrow = defineMinorCard({
  meta: {
    id: "H065_Scarecrow",
    name: "Scarecrow",
    deck: "H",
    number: 65,
    category: "CROP_PROVIDER",
    desc: ["Each time you take an unconditional __Sow__ action, you can pay 1 <WOOD> to sow <GRAIN> twice in exactly one empty <FIELD>."],
    cost: {},
    prerequisite: "1 empty Field",
    implemented: false,
  },
})
