import { defineOccupationCard } from '../card-source'

export const F118_ParquetSetter = defineOccupationCard({
  meta: {
    id: "F118_ParquetSetter",
    name: "Parquet Setter",
    deck: "F",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Work Phase, if you reduced the number of your unused Farmyard spaces, you get 1 <WOOD>. If you reduced it by 2 or more spaces, you also get 1 <FOOD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
