import { defineMinorCard } from '../card-source'

export const H021_LoveGarden = defineMinorCard({
  meta: {
    id: "H021_LoveGarden",
    name: "Love Garden",
    deck: "H",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase, if all action spaces with a __Build Rooms__ and __Family Growth__ action are occupied, you can take a __Family Growth with Room Only__ action."],
    cost: { food: 2 },
    prerequisite: "Basic Wish for Children in play",
    implemented: false,
  },
})
