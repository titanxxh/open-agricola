import { defineMinorCard } from '../card-source'

export const F047_SausageGrinder = defineMinorCard({
  meta: {
    id: "F047_SausageGrinder",
    name: "Sausage Grinder",
    deck: "F",
    number: 47,
    category: "FOOD_PROVIDER",
    desc: ["From now on, you get 1 additional <FOOD> for each Animal that you turn into <FOOD>."],
    cost: { stone: 2 },
    vp: 1,
    implemented: false,
  },
})
