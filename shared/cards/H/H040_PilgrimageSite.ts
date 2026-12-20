import { defineMinorCard } from '../card-source'

export const H040_PilgrimageSite = defineMinorCard({
  meta: {
    id: "H040_PilgrimageSite",
    name: "Pilgrimage Site",
    deck: "H",
    number: 40,
    category: "GOODS_PROVIDER",
    desc: ["This card is an action space for all. A player who uses it must pay you 1 <GRAIN> and gets 1 <VEGETABLE>, 1 <STONE>, and 1 <SCORE>. If you use it, pay to the general supply."],
    cost: {},
    extraVp: true,
    prerequisite: "At least 3 <SCORE> on Improvements excluding Bonus Points",
    implemented: false,
  },
})
