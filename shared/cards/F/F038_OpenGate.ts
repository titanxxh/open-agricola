import { defineMinorCard } from '../card-source'

export const F038_OpenGate = defineMinorCard({
  meta: {
    id: "F038_OpenGate",
    name: "Open Gate",
    deck: "F",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["At the start of the Feeding Phase of each Harvest, you can return 1 <SHEEP> to the general supply to get 1 <SCORE>."],
    cost: { stone: 1 },
    vp: 1,
    extraVp: true,
    implemented: false,
  },
})
