import { defineMinorCard } from '../card-source'

export const W080_FeastOven = defineMinorCard({
  meta: {
    id: "W080_FeastOven",
    name: "Feast Oven",
    deck: "W",
    number: 80,
    category: "FOOD_PROVIDER",
    desc: ["<FRUIT> <ARROW> 2 <FOOD>   <FRUIT> & <PIG> <ARROW> 5 <FOOD>", "<FRUIT> & <SHEEP> <ARROW> 5 <FOOD>   <FRUIT> & <CATTLE> <ARROW> 6 <FOOD>", "__Bake Bread__ action:", "<FRUIT> & <GRAIN> <ARROW> 6 <FOOD>"],
    cost: {
      fee: { clay: 3 },
      cards: { type: "Major", list: ["Major_Fireplace1", "Major_Fireplace2"] },
    },
    vp: 1,
    alsoCountsAs: ["major"],
    isCookery: true,
    isBaking: true,
    ovenIdentity: true,
    requiresIrrigation: true,
    implemented: false,
  },
})
