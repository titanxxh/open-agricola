import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import type { GameState } from '../../contract/types'
import { gainLeaf } from '../helpers/pay-gain-node'
import { getAdjacentBoardActionSpaceIds } from '../helpers/round-action-topology'
import { spaceHasPlayer } from '../../domain/space'
import type { CardImpl } from '../registry'

const CARD_ID = 'C117_Legworker'

export const hasAdjacentWorker = (state: GameState, playerId: string, spaceId: string): boolean => {
  const neighbours = getAdjacentBoardActionSpaceIds(state, spaceId)
  return state.actionSpaces.some((space) => neighbours.includes(space.id) && spaceHasPlayer(space, playerId))
}

const listener: CardListenerRegistration = {
  id: 'C117-legworker-before-space-use',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  mandatory: true,
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const spaceId = context.space?.id
    if (!spaceId) return
    if (!hasAdjacentWorker(context.state, context.player.id, spaceId)) return
    return { flow: gainLeaf(CARD_ID, { wood: 1 }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C117_Legworker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Legworker',
    deck: 'C',
    number: 117,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'Each time you use an action space that is orthogonally adjacent to another action space occupied by one of your people, you get 1 <WOOD>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const C117_Legworker_impl = C117_Legworker.impl
