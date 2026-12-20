import { defineOccupationCard } from '../card-source'

export const G156_ExperiencedFarmer = defineOccupationCard({
  meta: {
    id: "G156_ExperiencedFarmer",
    name: "Experienced Farmer",
    deck: "G",
    number: 156,
    category: "GOODS_PROVIDER",
    desc: ["Pile (from bottom to top) 1 <CATTLE>, 1 <CATTLE>, 1 <PIG>, 1 <SHEEP>, 1 <VEGETABLE>, 1 <GRAIN> on this card. Each Harvest, if you alone have the most <FIELD> tiles, you get the top Good."],
    cost: {},
    players: "4+",
    implemented: false,
  },
})
