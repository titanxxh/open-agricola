import type { ActionFlow } from '../../contract/types'
import type { CardListenerContext } from '../card-listeners'

export interface JumpLeafParams {
  sourceCard: string
  workerId?: string
  targetSpaceId: string
}

export const jumpLeaf = (p: JumpLeafParams): ActionFlow => ({
  type: 'leaf',
  actionId: 'place-farmer',
  expandFlow: true,
  sourceCard: p.sourceCard,
  actionContext: {
    viaCardJump: true,
    sourceCard: p.sourceCard,
    ...(p.workerId !== undefined ? { workerId: p.workerId } : {}),
    targetSpaceId: p.targetSpaceId,
  },
})

export const isJumpChainContains = (
  context: CardListenerContext,
  cardId: string,
): boolean => {
  const chain = context.actionContext?.jumpChain
  return Array.isArray(chain) && chain.includes(cardId)
}
