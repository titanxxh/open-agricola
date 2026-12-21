import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { TradeModifier } from '../../contract/types'

const CARD_ID = 'H014_ClayRoof'

const cardImpl = {
  modifiers: [{
    type: 'trade',
    cardId: CARD_ID,
    appliesTo: ['construct', 'renovation'],
    from: { clay: 1 },
    to: { reed: 1 },
    max: 2,
    scope: 'action',
  } as TradeModifier],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H014_ClayRoof = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: "Clay Roof",
    deck: "H",
    number: 14,
    category: "FARM_PLANNER",
    desc: ["Each time you renovate or build a Room, you can replace a cost of 1 or 2 <REED> with an equal amount of <CLAY>."],
    cost: {},
  },
  impl: cardImpl,
})

export const H014_ClayRoof_impl = H014_ClayRoof.impl
