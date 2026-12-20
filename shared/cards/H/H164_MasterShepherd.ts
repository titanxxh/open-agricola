import { defineOccupationCard } from '../card-source'

export const H164_MasterShepherd = defineOccupationCard({
  meta: {
    id: "H164_MasterShepherd",
    name: "Master Shepherd",
    deck: "H",
    number: 164,
    category: "LIVESTOCK_PROVIDER",
    desc: ["Place 1 <SHEEP> on each of the next 3 Round spaces. At the start of these Rounds, you get the <SHEEP>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
