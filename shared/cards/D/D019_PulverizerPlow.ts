import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { canStartAfterFee } from '../helpers/granted-action'
import type { CardImpl } from '../registry'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'D019_PulverizerPlow'
const listener: CardListenerRegistration = {
  id: 'D19-pulverizer-plow-after-collect',
  cardIds: [CARD_ID],
  phases: ['immediatelyAfter'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const gainPerRound = context.space?.gainPerRound ?? {}
    if ((gainPerRound.clay ?? 0) <= 0) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { clay: 1 }, actionId: 'plow' }, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: context.space.id, cost: { clay: 1 } }),
          {
            type: 'leaf',
            actionId: 'plow',
            sourceCard: CARD_ID,
          },
        ],
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D019_PulverizerPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Pulverizer Plow',
    deck: 'D',
    number: 19,
    category: 'FARM_PLANNER',
    desc: [
        'Immediately after each time you use a <CLAY> accumulation space, you can pay 1 <CLAY> to plow 1 <FIELD>. If you do, place that 1 <CLAY> on the accumulation space.',
      ],
    cost: { wood: 2 },
    prerequisite: '1 Occupation',
    occupationPrerequisites: { min: 1 },
  },
  impl: cardImpl,
})

export const D019_PulverizerPlow_impl = D019_PulverizerPlow.impl
