import { defineMinorCard } from '../card-source'

export const F035_AppleGarden = defineMinorCard({
  meta: {
    id: "F035_AppleGarden",
    name: "Apple Garden",
    deck: "F",
    number: 35,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, if you then have no <GRAIN> or no <VEGETABLE>, you get 2 <SCORE>. (You still get the negative <SCORE> for the missing Good.)"],
    cost: {},
    extraVp: true,
    implemented: false,
  },
})
