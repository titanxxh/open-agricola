import { defineMinorCard } from '../card-source'

export const F055_LampOil = defineMinorCard({
  meta: {
    id: "F055_LampOil",
    name: "Lamp Oil",
    deck: "F",
    number: 55,
    category: "FOOD_PROVIDER",
    desc: ["Each time before you pay the Occupation cost when playing an Occupation, you get 1 <FOOD>."],
    cost: {},
    vp: 1,
    prerequisite: "2 Animals",
    implemented: false,
  },
})
