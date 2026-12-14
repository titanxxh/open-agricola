import type { ActionFlow } from '../../contract/types'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import { getActionNewlyUsedTiles } from './farmyard-events'

export const optionalSecondPlow = (sourceCard: string, useId?: string): ActionFlow => ({
  type: 'leaf', actionId: 'plow', sourceCard, optional: true,
  actionContext: { plowPairSource: sourceCard, plowPairIndex: 2, plowPairUseId: useId },
})

export const pairedPlows = (sourceCard: string, available: number, useId?: string): ActionFlow => {
  const first: ActionFlow = {
    type: 'leaf', actionId: 'plow', sourceCard,
    actionContext: { plowPairSource: sourceCard, plowPairIndex: 1 },
  }
  if (available === 1) return { ...first, optional: true }
  return { type: 'seq', optional: true, children: [first, optionalSecondPlow(sourceCard, useId)] }
}

const plowedField = (context: CardListenerContext): boolean =>
  context.sourceCard !== undefined && context.actionContext?.plowPairSource === context.sourceCard
  && getActionNewlyUsedTiles(context).length === 1

export const completedPlowPair = (context: CardListenerContext): boolean =>
  context.actionContext?.plowPairIndex === 2 && plowedField(context)

export const spendPlowUse = (sourceCard: string, cost: 'once' | 'field'): CardListenerRegistration => ({
  id: `${sourceCard}-spend-plow-use`,
  cardIds: [sourceCard],
  actions: ['plow'],
  phases: ['immediatelyAfter'],
  mandatory: true,
  handler: context => {
    if (context.sourceCard !== sourceCard || !plowedField(context)) return
    if (cost === 'once' && context.actionContext?.plowPairIndex !== 1) return
    const flow: ActionFlow = cost === 'once'
      ? { type: 'leaf', actionId: 'special-effect', sourceCard, params: { kind: 'set-flag', flag: true } }
      : { type: 'leaf', actionId: 'pop-card-stack', sourceCard }
    return { sourceCard, flow, countCardUse: false }
  },
})
