import { defineOccupationCard } from '../card-source'

export const G114_Synergizer = defineOccupationCard({
  meta: {
    id: "G114_Synergizer",
    name: "Synergizer",
    deck: "G",
    number: 114,
    category: "CROP_PROVIDER",
    desc: ["Each time you use the __Farmland__ action space, add 1 or 3 to the current Round and place 1 <GRAIN> or <VEGETABLE> on the corresponding Round space, respectively. At the start of that Round, you get the Crop."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
