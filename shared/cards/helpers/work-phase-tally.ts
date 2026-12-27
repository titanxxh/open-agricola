import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { QueryableGameEvent } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardListenerAction } from '../listener-contract'
import { readCardExtraData } from './card-state'

const TALLY_KEY = 'workPhaseTally'
type WorkPhaseTally = { round: number; amount: number }

export const readWorkPhaseTally = (state: GameState, player: PlayerState, cardId: string): number => {
  const tally = readCardExtraData<WorkPhaseTally>(player, cardId, TALLY_KEY)
  return tally?.round === state.round ? tally.amount : 0
}

export const workPhaseTallyListener = ({ cardId, actions, count, infobox }: {
  cardId: string
  actions: CardListenerAction[]
  count: (events: readonly QueryableGameEvent[], owner: PlayerState) => number
  infobox?: (amount: number) => string
}): CardListenerRegistration => ({
  id: `${cardId}-work-phase-tally`,
  cardIds: [cardId],
  zones: ['hand', 'played'],
  actions,
  phases: ['after'],
  scope: 'any',
  mandatory: true,
  handler: ({ state, player, ownerPlayer, ownerCardZone, ownActionEvents, actionEvents }) => {
    if (state.roundPhase !== 'work') return
    const owner = ownerPlayer ?? player
    const added = count(ownActionEvents ?? actionEvents ?? [], owner)
    if (added <= 0) return
    const amount = readWorkPhaseTally(state, owner, cardId) + added
    const update = (params: Record<string, unknown>): ActionFlow => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
      actionContext: { targetPlayerId: owner.id }, params,
    })
    const remember = update({ kind: 'set-extra-data', key: TALLY_KEY, value: { round: state.round, amount } })
    return {
      sourceCard: cardId,
      countCardUse: false,
      flow: infobox && ownerCardZone === 'played'
        ? { type: 'seq', children: [remember, update({ kind: 'set-infobox', text: infobox(amount) })] }
        : remember,
    }
  },
})
