import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'

const CARD_ID = 'A115_ChiefForester'
const isWoodAccumulationSpace = (space: CardListenerContext['space']): boolean =>
  (space.gainPerRound?.wood ?? 0) > 0

const listener: CardListenerRegistration = {
  id: 'A115-chief-forester-before-collect',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isWoodAccumulationSpace(context.space)) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'sow',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { minSelections: 1, maxSelections: 1, autoResolveSingleSelection: true, fieldsOnly: true },
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A115_ChiefForester = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Chief Forester',
    deck: 'A',
    number: 115,
    category: 'CROP_PROVIDER',
    desc: ['Each time you use a <WOOD> accumulation space, you also get a __Sow__ action for exactly 1 <FIELD>.'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const A115_ChiefForester_impl = A115_ChiefForester.impl
