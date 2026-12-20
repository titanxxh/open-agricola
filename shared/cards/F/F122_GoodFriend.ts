import { defineOccupationCard } from '../card-source'

export const F122_GoodFriend = defineOccupationCard({
  meta: {
    id: "F122_GoodFriend",
    name: "Good Friend",
    deck: "F",
    number: 122,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 3 <WOOD>, 2 <CLAY>, 2 <STONE>, and 1 <REED> on this card. Each time another player spends Building Resources for a Minor Improvement, you can take 1 matching Good from this card."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
