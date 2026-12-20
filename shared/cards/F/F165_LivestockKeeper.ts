import { defineOccupationCard } from '../card-source'

export const F165_LivestockKeeper = defineOccupationCard({
  meta: {
    id: "F165_LivestockKeeper",
    name: "Livestock Keeper",
    deck: "F",
    number: 165,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <PIG> or, if you already have one, 1 <CATTLE>. In each Breeding Phase, you can pay exactly 1 <FOOD> to breed one type of Animal twice."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
