import { defineOccupationCard } from '../card-source'

export const G123_Surveyor = defineOccupationCard({
  meta: {
    id: "G123_Surveyor",
    name: "Surveyor",
    deck: "G",
    number: 123,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["In each Returning Home Phase, if all of your People return from action spaces on action space cards, you get 3 different Building Resources of your choice."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
