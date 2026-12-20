import { defineOccupationCard } from '../card-source'

export const G124_Gelder = defineOccupationCard({
  meta: {
    id: "G124_Gelder",
    name: "Gelder",
    deck: "G",
    number: 124,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 4 <FOOD> on this card. Each time you use an Animal accumulation space with exactly 1 Animal on it, you can remove exactly 1 of that <FOOD> to get 1 <STONE> and 1 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "1+",
    implemented: false,
  },
})
