import { defineMinorCard } from '../card-source'

export const H032_ParkBench = defineMinorCard({
  meta: {
    id: "H032_ParkBench",
    name: "Park Bench",
    deck: "H",
    number: 32,
    category: "POINTS_PROVIDER",
    desc: ["Randomly select a Farmyard space and place 1 <WOOD> from the general supply on it. It counts as used and can no longer be used for any other purpose."],
    cost: { wood: 1 },
    vp: 2,
    prerequisite: "8 unused Farmyard spaces",
    implemented: false,
  },
})
