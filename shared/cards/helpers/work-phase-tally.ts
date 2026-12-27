import type { ActionFlow, GameState, PlayerState } from '../../contract/types'
import type { QueryableGameEvent } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import type { CardListenerAction } from '../listener-contract'
import { readCardExtraData } from './card-state'

const TALLY_KEY = 'workPhaseTally'
type WorkPhaseTally = { round: number; amounts: Record<string, number> }

const amountsKeptBy = (state: GameState, holder: PlayerState, cardId: string): Record<string, number> => {
  const tally = readCardExtraData<WorkPhaseTally>(holder, cardId, TALLY_KEY)
  return tally?.round === state.round ? tally.amounts : {}
}

export const readWorkPhaseTally = (state: GameState, player: PlayerState, cardId: string): number =>
  state.players.reduce((sum, holder) => sum + (amountsKeptBy(state, holder, cardId)[player.id] ?? 0), 0)

export const workPhaseTallyListener = ({ cardId, actions, count, infobox }: {
  cardId: string
  actions: CardListenerAction[]
  count: (events: readonly QueryableGameEvent[], player: PlayerState) => number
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
    const holder = ownerPlayer ?? player
    const events = ownActionEvents ?? actionEvents ?? []
    const added = (ownerCardZone === 'hand' ? state.players : [holder])
      .map(seat => [seat.id, count(events, seat)] as const).filter(([, amount]) => amount > 0)
    if (added.length === 0) return
    const amounts = { ...amountsKeptBy(state, holder, cardId) }
    for (const [playerId, amount] of added) amounts[playerId] = (amounts[playerId] ?? 0) + amount
    const update = (params: Record<string, unknown>): ActionFlow => ({
      type: 'leaf', actionId: 'special-effect', sourceCard: cardId,
      actionContext: { targetPlayerId: holder.id }, params,
    })
    const remember = update({ kind: 'set-extra-data', key: TALLY_KEY, value: { round: state.round, amounts }, silent: true })
    return {
      sourceCard: cardId,
      countCardUse: false,
      flow: infobox && ownerCardZone === 'played'
        ? { type: 'seq', children: [remember, update({
            kind: 'set-infobox', text: infobox(readWorkPhaseTally(state, holder, cardId) + added[0]![1]),
          })] }
        : remember,
    }
  },
})
