import { defineOccupationCard } from '../card-source'

export const F123_Politician = defineOccupationCard({
  meta: {
    id: "F123_Politician",
    name: "Politician",
    deck: "F",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["When you play this card, you immediately get 1 <STONE>. Twice per Round, you can use this card to exchange 1 <REED> for 1 <STONE> or vice versa."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
