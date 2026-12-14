import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { getCardStack, pushToCardStack } from '../helpers/card-state'
import { pairedPlows, spendPlowUse } from '../helpers/paired-plow'
import type { CardImpl } from '../registry'

const CARD_ID = 'C019_SwingPlow'
const listener: CardListenerRegistration = {
  id: 'C19-swing-plow-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  mandatory: true,
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (context.space?.id !== 'farmland') return
    const stack = getCardStack(context.player, CARD_ID)
    if (stack.length === 0) return
    return { flow: pairedPlows(CARD_ID, stack.length, context.actionSpaceUse?.useId), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener, spendPlowUse(CARD_ID, 'field')],
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => {
      pushToCardStack(player, CARD_ID, ['field', 'field', 'field', 'field'])
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C019_SwingPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Swing Plow',
    deck: 'C',
    number: 19,
    category: 'FARM_PLANNER',
    desc: ['Place 4 <FIELD> tiles on this card. Each time you use the __Farmland__ action space, you can also plow up to 2 <FIELD> from this card.'],
    cost: { wood: 3 },
    prerequisite: '3 Occupations',
    occupationPrerequisites: { min: 3 },
  },
  presentation: { stack: true },
  impl: cardImpl,
})

export const C019_SwingPlow_impl = C019_SwingPlow.impl
