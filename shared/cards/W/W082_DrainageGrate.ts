import { defineMinorCard } from '../card-source'

export const W082_DrainageGrate = defineMinorCard({
  meta: {
    id: "W082_DrainageGrate",
    name: "Drainage Grate",
    deck: "W",
    number: 82,
    category: "GOODS_PROVIDER",
    desc: ["Each time you build 1/2/3 Canals, you also get 1 <FOOD>/<GRAIN>/<FOOD>."],
    cost: { wood: 1 },
    prerequisite: "1 Occupation",
    occupationPrerequisites: { min: 1 },
    requiresIrrigation: true,
    implemented: false,
  },
})
