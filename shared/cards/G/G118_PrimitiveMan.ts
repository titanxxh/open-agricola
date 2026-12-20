import { defineOccupationCard } from '../card-source'

export const G118_PrimitiveMan = defineOccupationCard({
  meta: {
    id: "G118_PrimitiveMan",
    name: "Primitive Man",
    deck: "G",
    number: 118,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the start of Rounds 1-5/6-9/10-14, if you have no Improvements in front of you, you get 1 <WOOD>/Building Resource/Good of your choice."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
