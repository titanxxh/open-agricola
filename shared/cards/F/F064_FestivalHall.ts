import { defineMinorCard } from '../card-source'

export const F064_FestivalHall = defineMinorCard({
  meta: {
    id: "F064_FestivalHall",
    name: "Festival Hall",
    deck: "F",
    number: 64,
    category: "FOOD_PROVIDER",
    desc: ["At the end of the Field Phase of each Harvest, you can use this card to exchange exactly 1 <GRAIN> for 1 Building Resource of your choice and 2 <FOOD>."],
    cost: { wood: 1, clay: 1 },
    vp: 1,
    prerequisite: "2 Grain Fields",
    implemented: false,
  },
})
