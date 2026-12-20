import { defineOccupationCard } from '../card-source'

export const H113_Gardener = defineOccupationCard({
  meta: {
    id: "H113_Gardener",
    name: "Gardener",
    deck: "H",
    number: 113,
    category: "CROP_PROVIDER",
    desc: ["Each time you harvest <VEGETABLE> from your <FIELD>, you can take the <VEGETABLE> from the general supply instead. (If you do, the <VEGETABLE> remain on your <FIELD>.)"],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
