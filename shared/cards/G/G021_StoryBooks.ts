import { defineMinorCard } from '../card-source'

export const G021_StoryBooks = defineMinorCard({
  meta: {
    id: "G021_StoryBooks",
    name: "Story Books",
    deck: "G",
    number: 21,
    category: "ACTIONS_BOOSTER",
    desc: ["At the end of each Work Phase in which you have taken a __Family Growth__ action, you get 1 Animal of your choice."],
    cost: { wood: 1, reed: 1 },
    implemented: false,
  },
})
