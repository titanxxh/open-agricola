import { defineMinorCard } from '../card-source'

export const F083_Ram = defineMinorCard({
  meta: {
    id: "F083_Ram",
    name: "Ram",
    deck: "F",
    number: 83,
    category: "LIVESTOCK_PROVIDER",
    desc: ["This card is considered a <SHEEP> for scoring and breeding. Each Harvest, you must pay 1 <FOOD> for it or discard it. Your <SHEEP> also breed at the end of Rounds 6, 8, 10, and 12."],
    cost: { sheep: 1 },
    vp: 1,
    implemented: false,
  },
})
