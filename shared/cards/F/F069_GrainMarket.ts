import { defineMinorCard } from '../card-source'

export const F069_GrainMarket = defineMinorCard({
  meta: {
    id: "F069_GrainMarket",
    name: "Grain Market",
    deck: "F",
    number: 69,
    category: "CROP_PROVIDER",
    desc: ["Immediately after each time you harvest at least 1 <GRAIN>, you can use this card to exchange exactly 1 <GRAIN> in your supply for 1 <VEGETABLE>."],
    cost: {},
    vp: 1,
    prerequisite: "3 Grain Fields",
    implemented: false,
  },
})
