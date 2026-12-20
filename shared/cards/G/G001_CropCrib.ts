import { defineMinorCard } from '../card-source'

export const G001_CropCrib = defineMinorCard({
  meta: {
    id: "G001_CropCrib",
    name: "Crop Crib",
    deck: "G",
    number: 1,
    category: "FARM_PLANNER",
    desc: ["Immediately return 1 planted <FIELD> with 3 sown <GRAIN> in it. If you do, you can build a Room at no additional cost."],
    cost: { grain: 1, wood: 1 },
    prerequisite: "2 planted Fields",
    passing: true,
    implemented: false,
  },
})
