import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { canStartFencing } from '../../actions/effects/fencing'
import type { CardImpl } from '../registry'

const CARD_ID = 'A170_Hayward'
const FENCE_CONTEXT = { trueAction: false }

const anytimeListener: CardListenerRegistration = {
  id: 'A170-hayward-anytime-fence',
  cardIds: [CARD_ID],
  actions: ['anytime'],
  phases: ['anytime' as ActionHookPhase],
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!canStartFencing(context.actionHooks, context.state, context.player, undefined, FENCE_CONTEXT, { sourceCard: CARD_ID })) return
    return {
      flow: {
        type: 'leaf',
        actionId: 'fence',
        sourceCard: CARD_ID,
        actionContext: FENCE_CONTEXT,
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [anytimeListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const A170_Hayward = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Hayward',
    deck: 'A',
    number: 170,
    category: 'FARM_PLANNER',
    desc: ['You can build <FENCE> at any time without placing a person. (This is not considered a __Build Fences__ action.)'],
    cost: {},
    players: '5+',
  },
  impl: cardImpl,
})

export const A170_Hayward_impl = A170_Hayward.impl
