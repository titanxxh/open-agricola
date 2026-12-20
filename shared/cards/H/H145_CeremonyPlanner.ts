import { defineOccupationCard } from '../card-source'

export const H145_CeremonyPlanner = defineOccupationCard({
  meta: {
    id: "H145_CeremonyPlanner",
    name: "Ceremony Planner",
    deck: "H",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Immediately, and each time another player builds at least 1 Room, you get 1 <REED>. In a 3-player game, you also get exactly 1 <REED> before each time you build Rooms."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
