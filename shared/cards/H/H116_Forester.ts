import { defineOccupationCard } from '../card-source'

export const H116_Forester = defineOccupationCard({
  meta: {
    id: "H116_Forester",
    name: "Forester",
    deck: "H",
    number: 116,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Each time you use an unconditional __Sow__ action, you can plant up to 4 stacks of <WOOD> on this card as you would <GRAIN>. This card is not considered a <FIELD>."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
