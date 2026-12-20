import { defineMinorCard } from '../card-source'

export const H029_Cockaigne = defineMinorCard({
  meta: {
    id: "H029_Cockaigne",
    name: "Cockaigne",
    deck: "H",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["Once this game, when you have <GRAIN> and <VEGETABLE> in your supply and <SHEEP> and <PIG> on your Farm, you can skip a Work Phase to get 8 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "At most 1 Occupation",
    occupationPrerequisites: { max: 1 },
    implemented: false,
  },
})
