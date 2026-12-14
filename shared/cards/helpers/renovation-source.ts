import type { CardListenerContext } from '../card-listeners'
import { getPlayerActionSpaceConfig } from '../player-action-space'

export const isPrintedRedevelopment = (spaceId: string) =>
  spaceId === 'house-redevelopment' || spaceId === 'farm-redevelopment'

export const matchesRenovationSource = (context: CardListenerContext, sourceCardId: string | undefined) => {
  const spaceId = context.space.id
  if (isPrintedRedevelopment(spaceId)) return sourceCardId === context.sourceCard
  return sourceCardId !== undefined && sourceCardId === getPlayerActionSpaceConfig(spaceId)?.cardId
}

export const isActionSpaceRenovation = (context: CardListenerContext) =>
  context.actionContext?.targetSpaceId === context.space.id && matchesRenovationSource(context, context.sourceCard)
