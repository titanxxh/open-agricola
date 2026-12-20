import { defineOccupationCard } from '../card-source'

export const F085_CountryDoctor = defineOccupationCard({
  meta: {
    id: "F085_CountryDoctor",
    name: "Country Doctor",
    deck: "F",
    number: 85,
    category: "FARM_PLANNER",
    desc: ["Once this game, if you have 3 planted <FIELD> when taking a __Family Growth__ action, you can take that action even without Room."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
