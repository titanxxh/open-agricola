import { defineOccupationCard } from '../card-source'

export const G161_FamilyPhysician = defineOccupationCard({
  meta: {
    id: "G161_FamilyPhysician",
    name: "Family Physician",
    deck: "G",
    number: 161,
    category: "CROP_PROVIDER",
    desc: ["Each time before you use an action space that is orthogonally adjacent to 2/3/4+ action spaces occupied by other players, you get 1 <FOOD>/<GRAIN>/<VEGETABLE>."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
