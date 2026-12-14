import type { ActionFlow } from '../../contract/types'
import type { CardListenerContext } from '../card-listeners'
import { getActionNewlyUsedTiles } from './farmyard-events'

export const optionalSecondPlow = (sourceCard: string, useId?: string, after?: ActionFlow): ActionFlow => {
  const plow: ActionFlow = {
    type: 'leaf', actionId: 'plow', sourceCard,
    actionContext: { plowPairSource: sourceCard, plowPairUseId: useId },
  }
  return after ? { type: 'seq', optional: true, children: [plow, after] } : { ...plow, optional: true }
}

export const completedPlowPair = (context: CardListenerContext): boolean =>
  context.sourceCard !== undefined && context.actionContext?.plowPairSource === context.sourceCard
  && getActionNewlyUsedTiles(context).length === 1

export const storedFieldPlows = (sourceCard: string, available: number, useId?: string): ActionFlow => {
  const spendField = (): ActionFlow => ({ type: 'leaf', actionId: 'pop-card-stack', sourceCard })
  const children: ActionFlow[] = [{ type: 'leaf', actionId: 'plow', sourceCard }, spendField()]
  if (available >= 2) children.push(optionalSecondPlow(sourceCard, useId, spendField()))
  return { type: 'seq', optional: true, children }
}
