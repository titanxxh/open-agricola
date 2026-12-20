import { defineMinorCard } from '../card-source'

export const F081_StorageShed = defineMinorCard({
  meta: {
    id: "F081_StorageShed",
    name: "Storage Shed",
    deck: "F",
    number: 81,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["Place 1 <STABLE> from your Farmyard on this card, irretrievably. Each time before you play a Minor Improvement, you get 1 Building Resource of your choice."],
    cost: {},
    vp: 1,
    prerequisite: "1 Stable",
    implemented: false,
  },
})
