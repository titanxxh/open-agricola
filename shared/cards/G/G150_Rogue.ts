import { defineOccupationCard } from '../card-source'

export const G150_Rogue = defineOccupationCard({
  meta: {
    id: "G150_Rogue",
    name: "Rogue",
    deck: "G",
    number: 150,
    category: "ACTIONS_BOOSTER",
    desc: ["Once per Round, if you have no Minor Improvements in play, you can use an occupied action space (except __Meeting Place__)."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
