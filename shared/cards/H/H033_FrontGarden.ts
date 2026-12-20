import { defineMinorCard } from '../card-source'

export const H033_FrontGarden = defineMinorCard({
  meta: {
    id: "H033_FrontGarden",
    name: "Front Garden",
    deck: "H",
    number: 33,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, you get 1 <SCORE> for each unused Farmyard space surrounding your House, including diagonally. (You still get the negative <SCORE> for those unused spaces.)"],
    cost: { stone: 1 },
    extraVp: true,
    implemented: false,
  },
})
