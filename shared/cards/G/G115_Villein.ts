import { defineOccupationCard } from '../card-source'

export const G115_Villein = defineOccupationCard({
  meta: {
    id: "G115_Villein",
    name: "Villein",
    deck: "G",
    number: 115,
    category: "CROP_PROVIDER",
    desc: ["Each time after you play an Improvement/Occupation (including this one), you can take a __Bake Bread__/__Sow__ action."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
