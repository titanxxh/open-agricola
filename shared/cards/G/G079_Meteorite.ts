import { defineMinorCard } from '../card-source'

export const G079_Meteorite = defineMinorCard({
  meta: {
    id: "G079_Meteorite",
    name: "Meteorite",
    deck: "G",
    number: 79,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <STONE> from the general supply in an empty <FIELD>, which is no longer empty. You can spend the <STONE> at any time. During scoring, you get 1 <SCORE> if it remains."],
    cost: {},
    extraVp: true,
    prerequisite: "1 empty Field",
    implemented: false,
  },
})
