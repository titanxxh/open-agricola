import type { ActionDefinition } from '../../contract/types'
import { incCounter } from '../../cards/helpers/card-state'
import { findPlayerById } from '../../domain/player'

export const bonusVpAmount = (params: Record<string, unknown> | undefined): number | undefined => {
  const amount = params?.amount === undefined ? 1 : params.amount
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 1 ? amount : undefined
}

export const bonusVpAction: ActionDefinition = {
  id: 'bonus-vp',
  nameKey: 'actions.bonus-vp.name',
  descriptionKey: 'actions.bonus-vp.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: ({ state, player, sourceCard, params, actionContext, eventSink }) => {
    const amount = bonusVpAmount(params)
    if (!sourceCard || amount === undefined) {
      return { type: 'fail', errorKey: 'log.exchangeFail' }
    }
    const targetId = (actionContext as { targetPlayerId?: string } | undefined)?.targetPlayerId
    const target = findPlayerById(state, targetId) ?? player
    incCounter(target, sourceCard, 'bonusVp', amount)
    eventSink?.emit<'card.stateChanged'>({
      type: 'card.stateChanged',
      cardId: sourceCard,
      key: 'bonusVp',
      targetPlayerId: target.id,
    })
    return { type: 'ok' }
  },
}
