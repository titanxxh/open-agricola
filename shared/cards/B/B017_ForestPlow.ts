import { defineMinorCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { CardImpl } from '../registry'
import { canStartAfterFee } from '../helpers/granted-action'
import { returnToSpaceLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'B017_ForestPlow'
const isWoodAccumulationSpace = (space: CardListenerContext['space']): boolean =>
  (space?.gainPerRound?.wood ?? 0) > 0

const listener: CardListenerRegistration = {
  id: 'B17-forest-plow-after-collect',
  cardIds: [CARD_ID],
  phases: ['after'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    if (!isWoodAccumulationSpace(context.space)) return
    if (!canStartAfterFee({ cardId: CARD_ID, fee: { wood: 2 }, actionId: 'plow' }, context.state, context.player, context.actionHooks)) return
    return {
      flow: {
        type: 'seq',
        optional: true,
        children: [
          returnToSpaceLeaf({ cardId: CARD_ID, targetSpaceId: context.space.id, cost: { wood: 2 } }),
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

export const B017_ForestPlow = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Forest Plow',
    deck: 'B',
    number: 17,
    category: 'FARM_PLANNER',
    desc: ['Each time after you use a <WOOD> accumulation space, you can pay 2 <WOOD> to plow 1 <FIELD>. Place the paid <WOOD> on the accumulation space (for the next visitor).'],
    cost: { wood: 1 },
  },
  impl: cardImpl,
})

export const B017_ForestPlow_impl = B017_ForestPlow.impl
