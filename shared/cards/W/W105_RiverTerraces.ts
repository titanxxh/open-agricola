import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { sowPlowedFieldListener } from '../helpers/sow-plowed-field'

const CARD_ID = 'W105_RiverTerraces'

const cardImpl = {
  listeners: [sowPlowedFieldListener({ id: 'W105-river-terraces-sow-plowed-field', cardId: CARD_ID, minWater: 3 })],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const W105_RiverTerraces = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "River Terraces",
    deck: "W",
    number: 105,
    category: "CROP_PROVIDER",
    desc: ["Each time you plow a <FIELD> next to 3 or more Canals, you can immediately sow in it."],
    cost: { wood: 2 },
    requiresIrrigation: true,
  },
  impl: cardImpl,
})

export const W105_RiverTerraces_impl = W105_RiverTerraces.impl
