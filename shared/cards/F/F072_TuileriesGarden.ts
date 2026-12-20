import { defineMinorCard } from '../card-source'

export const F072_TuileriesGarden = defineMinorCard({
  meta: {
    id: "F072_TuileriesGarden",
    name: "Tuileries Garden",
    deck: "F",
    number: 72,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you use the __Farmland__ action space, you get your choice of 1 additional <GRAIN> or <VEGETABLE>, which you can immediately sow."],
    cost: { stone: 3, wood: 1 },
    vp: 1,
    prerequisite: "4 Occupations",
    occupationPrerequisites: { min: 4 },
    implemented: false,
  },
})
