import { hasCollectableResources } from '../../actions/effects/collect'
import type { ActionFlow, GameState } from '../../contract/types'
import { findActionSpaceById } from '../../domain/space'

const borrowedFlow = (cardId: string, state: GameState, spaceId: string, flow: ActionFlow): ActionFlow[] => {
  if (flow.type === 'leaf') {
    const actionContext = { targetSpaceId: spaceId, purchaseActionCardId: spaceId, ...flow.actionContext }
    if (flow.actionId === 'collect' && !hasCollectableResources({ state, actionContext })) return []
    return [{ ...flow, sourceCard: cardId, actionContext }]
  }
  const children = flow.children.flatMap(child => borrowedFlow(cardId, state, spaceId, child))
  return children.length > 1 ? [{ ...flow, children }] : children
}

export const spaceEffectsFlow = (cardId: string, state: GameState, spaceId: string): ActionFlow | undefined => {
  const flow = findActionSpaceById(state, spaceId)?.flow
  return flow && borrowedFlow(cardId, state, spaceId, JSON.parse(JSON.stringify(flow)) as ActionFlow)[0]
}
