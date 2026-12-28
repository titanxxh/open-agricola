import { defineOccupationCard } from '../card-source'
import type { ActionFlow } from '../../contract/types'
import { canStartAfterFee, canStartGrantedAction } from '../helpers/granted-action'
import type { CardImpl } from '../registry'

const CARD_ID = 'D129_LumberVirtuoso'

const cardImpl = {
  effect: {
  id: CARD_ID,
  onStartHarvest: (state, player, ctx) => {
    if (player.resources.wood < 5) return

    const excessWood = player.resources.wood - 5
    const discardExcess = { cardId: CARD_ID, actionId: 'discard-goods', params: { wood: excessWood } }
    if (excessWood > 0 && !canStartGrantedAction(discardExcess, state, player, ctx?.actionHooks)) return

    const options: ActionFlow[] = []
    const canStart = (actionId: string, actionContext?: Record<string, unknown>) => canStartAfterFee({
      cardId: CARD_ID, fee: { wood: excessWood }, actionId, ...(actionContext ? { actionContext } : {}),
    }, state, player, ctx?.actionHooks)

    const stablesFlow: ActionFlow = excessWood > 0
      ? {
          type: 'seq',
          children: [
            { type: 'leaf', actionId: discardExcess.actionId, sourceCard: CARD_ID, params: { ...discardExcess.params } },
            { type: 'leaf', actionId: 'stables', sourceCard: CARD_ID },
          ],
        }
      : { type: 'leaf', actionId: 'stables', sourceCard: CARD_ID }
    if (canStart('stables')) options.push(stablesFlow)

    {
      const roomFlow: ActionFlow = excessWood > 0
        ? {
            type: 'seq',
            children: [
              { type: 'leaf', actionId: discardExcess.actionId, sourceCard: CARD_ID, params: { ...discardExcess.params } },
              { type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, actionContext: { allowedRoomTypes: ['wood'] } },
            ],
          }
        : { type: 'leaf', actionId: 'construct', sourceCard: CARD_ID, actionContext: { allowedRoomTypes: ['wood'] } }
      if (canStart('construct', { allowedRoomTypes: ['wood'] })) options.push(roomFlow)
    }

    if (options.length === 0) return

    const choice: ActionFlow = options.length === 1
      ? { ...options[0]!, optional: true } as ActionFlow
      : { type: 'xor', optional: true, children: options }

    return choice
  },
},
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D129_LumberVirtuoso = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Lumber Virtuoso',
    deck: 'D',
    number: 129,
    category: 'ACTIONS_BOOSTER',
    desc: [
        'Each harvest in which you have at least 5 <WOOD> in your supply, you can discard down to 5 <WOOD> to take a __Build Stables__ or __Build Wood Rooms__ action by paying the usual costs.',
      ],
    cost: {},
    players: '3+',
  },
  impl: cardImpl,
})

export const D129_LumberVirtuoso_impl = D129_LumberVirtuoso.impl
