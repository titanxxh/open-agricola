import { defineMinorCard } from '../card-source'

export const H022_SpeculoosBakery = defineMinorCard({
  meta: {
    id: "H022_SpeculoosBakery",
    name: "Speculoos Bakery",
    deck: "H",
    number: 22,
    category: "ACTIONS_BOOSTER",
    desc: ["Each time you use the __Grain Utilization__ action space, you can also pay 1 <GRAIN>. If you do, you can place a Person from your supply later that Round."],
    cost: { wood: 2, clay: 2 },
    vp: 1,
    implemented: false,
  },
})
