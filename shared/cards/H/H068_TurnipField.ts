import { defineMinorCard } from '../card-source'

export const H068_TurnipField = defineMinorCard({
  meta: {
    id: "H068_TurnipField",
    name: "Turnip Field",
    deck: "H",
    number: 68,
    category: "CROP_PROVIDER",
    desc: ["This card is a <FIELD> that can only grow <VEGETABLE>. When you play this card, you can also take a __Sow__ action."],
    cost: { food: 1 },
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
