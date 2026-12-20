import { defineOccupationCard } from '../card-source'

export const H091_FieldServant = defineOccupationCard({
  meta: {
    id: "H091_FieldServant",
    name: "Field Servant",
    deck: "H",
    number: 91,
    category: "FARM_PLANNER",
    desc: ["Once you live in a Stone House, at the start of each Round, you can pay 2 <FOOD> to plow 1 <FIELD>, which comes preplanted with 1 <VEGETABLE> (instead of 2)."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
