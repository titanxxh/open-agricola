import { defineOccupationCard } from '../card-source'

export const F097_FarmSchoolGraduate = defineOccupationCard({
  meta: {
    id: "F097_FarmSchoolGraduate",
    name: "Farm School Graduate",
    deck: "F",
    number: 97,
    category: "ACTIONS_BOOSTER",
    desc: ["You can only play this card as your first Occupation. You may no longer use any __Lessons__ action spaces. At the start of each Harvest, you can pay 2 <FOOD> to play an Occupation."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
