import { defineMinorCard } from '../card-source'
import type { TradeModifier } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'D015_ClaySupports'

export const D015_ClaySupports = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Clay Supports',
    deck: 'D',
    number: 15,
    category: 'FARM_PLANNER',
    desc: ['Each time you build a <CLAY> room, you can pay 2 <CLAY>, 1 <WOOD>, and 1 <REED> instead of 5 <CLAY> and 2 <REED>.'],
    cost: { wood: 2 },
  },
  impl: {
  modifiers: [{
        type: 'trade',
        cardId: CARD_ID,
        appliesTo: ['construct'],
        scope: 'unit',
        unitPrice: { clay: 2, wood: 1, reed: 1 },
        from: {},
        to: {},
        conditions: { roomMaterialClay: 1 },
      } as TradeModifier],
} satisfies CardImpl,
})

export const D015_ClaySupports_impl = D015_ClaySupports.impl
