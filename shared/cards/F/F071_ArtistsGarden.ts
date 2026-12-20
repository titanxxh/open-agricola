import { defineMinorCard } from '../card-source'

export const F071_ArtistsGarden = defineMinorCard({
  meta: {
    id: "F071_ArtistsGarden",
    name: "Artist's Garden",
    deck: "F",
    number: 71,
    category: "CROP_PROVIDER",
    desc: ["In the Returning Home Phase of each Round, you can harvest exactly 1 <FIELD>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Occupations",
    occupationPrerequisites: { min: 3 },
    implemented: false,
  },
})
