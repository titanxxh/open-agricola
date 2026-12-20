import { defineOccupationCard } from '../card-source'

export const G121_SoilNutritionist = defineOccupationCard({
  meta: {
    id: "G121_SoilNutritionist",
    name: "Soil Nutritionist",
    deck: "G",
    number: 121,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you plow at least 1 <FIELD>, you get 2 <CLAY>. Each time you sow, you can pay 1 <CLAY> per <FIELD> that you have to add 1 additional Good in each newly sown <FIELD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
