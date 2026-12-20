import { defineMinorCard } from '../card-source'

export const F021_BackDoor = defineMinorCard({
  meta: {
    id: "F021_BackDoor",
    name: "Back Door",
    deck: "F",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["When you play this card, if the __Basic Wish for Children__ action space is occupied by another player, you can immediately place a Person on that space and use it."],
    cost: {},
    prerequisite: "Basic Wish for Children action space revealed",
    implemented: false,
  },
})
