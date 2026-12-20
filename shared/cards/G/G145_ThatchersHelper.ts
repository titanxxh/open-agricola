import { defineOccupationCard } from '../card-source'

export const G145_ThatchersHelper = defineOccupationCard({
  meta: {
    id: "G145_ThatchersHelper",
    name: "Thatcher's Helper",
    deck: "G",
    number: 145,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <REED>, 1 <WOOD>, 1 <WOOD>, 1 <REED>, 1 <WOOD>, and 1 <REED> on this card. After each __Family Growth__ action (by any player), you can get the top Good; if you take <REED>, you must pay 1 <FOOD>."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
