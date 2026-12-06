import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookPhase, ActionHookResult } from '../../actions/hooks'
import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import { isCardFlagged } from '../helpers/card-state'
import { gainLeaf } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'B163_Pastor'
const evaluatePastorTrigger = (
  state: GameState,
  ownerPlayer: PlayerState,
): ActionFlow | null => {
  if (isCardFlagged(ownerPlayer, CARD_ID)) return null
  if (ownerPlayer.rooms !== 2) return null
  const othersWith2Rooms = (state.players ?? []).filter(
    (p) => p.id !== ownerPlayer.id && p.rooms === 2,
  )
  if (othersWith2Rooms.length > 0) return null
  return {
    type: 'seq',
    children: [
      gainLeaf(CARD_ID, { wood: 3, clay: 2, reed: 1, stone: 1 }),
      { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-flag', flag: true } },
    ],
  }
}

const listener: CardListenerRegistration = {
  id: 'B163-pastor-after-construct',
  cardIds: [CARD_ID],
  actions: ['construct'],
  phases: ['after' as ActionHookPhase],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const ownerPlayer = context.ownerPlayer
    if (!ownerPlayer) return
    const flow = evaluatePastorTrigger(context.state, ownerPlayer)
    if (!flow) return
    return { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [listener],
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => evaluatePastorTrigger(state, player) ?? undefined,
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const B163_Pastor = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Pastor',
    deck: 'B',
    number: 163,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'Once you are the only player to live in a house with only 2 rooms, you immediately get 3 <WOOD>, 2 <CLAY>, 1 <REED>, and 1 <STONE> (only once).',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const B163_Pastor_impl = B163_Pastor.impl
