import { defineMinorCard } from '../card-source'

export const H017_OxTeam = defineMinorCard({
  meta: {
    id: "H017_OxTeam",
    name: "Ox Team",
    deck: "H",
    number: 17,
    category: "FARM_PLANNER",
    desc: ["When you play this card, you can immediately plow a number of Fields equal to the number of complete Rounds left to play, to a maximum of 3 Fields."],
    cost: { wood: 3 },
    vp: 1,
    prerequisite: "2 Cattle",
    implemented: false,
  },
})
