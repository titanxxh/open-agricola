import { defineOccupationCard } from '../card-source'

export const H119_FieldForestMaster = defineOccupationCard({
  meta: {
    id: "H119_FieldForestMaster",
    name: "Field Forest Master",
    deck: "H",
    number: 119,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["You immediately get 1 <WOOD> for each of your <FIELD> tiles and place an equal amount here. Each time you take an unconditional __Sow__ action, you also get 1 <WOOD> from here."],
    cost: {},
    players: "1+",
    implemented: false,
  },
})
