import { defineOccupationCard } from '../card-source'

export const G138_EmployeeOfTheMonth = defineOccupationCard({
  meta: {
    id: "G138_EmployeeOfTheMonth",
    name: "Employee of the Month",
    deck: "G",
    number: 138,
    category: "GOODS_PROVIDER",
    desc: ["Place different Goods on each of the next Round spaces, up to the number of Occupations you have played before this one. At the start of these Rounds, you get the respective Good."],
    cost: {},
    players: "3+",
    implemented: false,
  },
})
