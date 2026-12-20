import { defineOccupationCard } from '../card-source'

export const H148_SheepHerder = defineOccupationCard({
  meta: {
    id: "H148_SheepHerder",
    name: "Sheep Herder",
    deck: "H",
    number: 148,
    category: "FARM_PLANNER",
    desc: ["You can immediately build exactly 1 <STABLE> without paying <WOOD>. You can keep up to 2 <SHEEP> in exactly 1 unused Farmyard space. (The space still counts as unused.)"],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
