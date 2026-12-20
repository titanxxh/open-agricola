import { defineOccupationCard } from '../card-source'

export const G147_AnimalNurse = defineOccupationCard({
  meta: {
    id: "G147_AnimalNurse",
    name: "Animal Nurse",
    deck: "G",
    number: 147,
    category: "LIVESTOCK_PROVIDER",
    desc: ["After each Breeding Phase, you can pay 2 <FOOD> to get 1 Animal of a type that another player has just bred. If you already have that type, you do not have to pay the <FOOD>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
