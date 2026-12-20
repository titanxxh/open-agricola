import { defineMinorCard } from '../card-source'

export const H037_Outhouse = defineMinorCard({
  meta: {
    id: "H037_Outhouse",
    name: "Outhouse",
    deck: "H",
    number: 37,
    category: "POINTS_PROVIDER",
    desc: ["You can only play this card if there is at least one other player with fewer than 2 Occupations in front of them. (Your Occupation count does not matter.)"],
    cost: { wood: 1, clay: 1 },
    vp: 2,
    prerequisite: "see below",
    implemented: false,
  },
})
