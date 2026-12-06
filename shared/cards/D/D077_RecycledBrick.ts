import { defineMinorCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { GameState, PlayerState } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'D077_RecycledBrick'

const findOwner = (state: GameState): PlayerState | undefined =>
  state.players?.find((p) => p.minorPlayed.includes(CARD_ID))

const listener: CardListenerRegistration = {
  id: 'D77-recycled-brick-any-renovate-stone',
  cardIds: [CARD_ID],
  actions: ['renovate-house'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const owner = findOwner(context.state)
    if (!owner) return

    const renovatingPlayer = context.triggerPlayer ?? context.player
    if (renovatingPlayer.houseType !== 'stone') return

    const rooms = renovatingPlayer.rooms
    if (rooms <= 0) return

    return { flow: gainLeaf(CARD_ID, { clay: rooms }), sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D077_RecycledBrick = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Recycled Brick',
    deck: 'D',
    number: 77,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: ['Each time any player (including you) renovates to <STONE>, you get 1 <CLAY> for each newly renovated room.'],
    cost: { food: 1 },
    prerequisite: '3 Occupations',
    occupationPrerequisites: { min: 3 },
  },
  impl: cardImpl,
})

export const D077_RecycledBrick_impl = D077_RecycledBrick.impl
