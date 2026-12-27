import type { GameState, PlayerState } from '../../contract/types'
import { createEventQuery, type QueryableGameEvent } from '../../events/query'
import type { CardListenerRegistration } from '../card-listeners'
import { ownerSpecialEffect } from './action-space-tokens'
import { readCardExtraData } from './card-state'

const OTHER_BEGGING_KEY = 'otherBegging'

const otherBeggingKeptBy = (holder: PlayerState, cardId: string): Record<string, number> =>
  readCardExtraData<Record<string, number>>(holder, cardId, OTHER_BEGGING_KEY) ?? {}

const otherBegging = (state: GameState, playerId: string, cardId: string): number =>
  state.players.reduce((sum, holder) => sum + (otherBeggingKeptBy(holder, cardId)[playerId] ?? 0), 0)

const otherBeggingReceived = (events: readonly QueryableGameEvent[], playerId: string, cardId: string): number =>
  createEventQuery(events).filter('resource.moved', event =>
    event.to.kind === 'player' && event.to.playerId === playerId && event.sourceCardId !== cardId)
    .reduce((sum, event) => sum + (event.resources.begging ?? 0), 0)

export const returnableBegging = (state: GameState, player: PlayerState, cardId: string): number =>
  Math.max(0, player.resources.begging - otherBegging(state, player.id, cardId))

export const beggingSourceListeners = (cardId: string): CardListenerRegistration[] => {
  const registration = {
    cardIds: [cardId],
    zones: ['hand', 'played'],
    phases: ['after'],
    scope: 'any',
    mandatory: true,
    handler: ({ state, player, ownerPlayer, ownerCardZone, ownActionEvents, actionEvents }) => {
      const holder = ownerPlayer ?? player
      const events = ownActionEvents ?? actionEvents ?? []
      const amounts = { ...otherBeggingKeptBy(holder, cardId) }
      let changed = false
      for (const seat of ownerCardZone === 'hand' ? state.players : [holder]) {
        const before = otherBegging(state, seat.id, cardId)
        const now = Math.min(before + otherBeggingReceived(events, seat.id, cardId), seat.resources.begging)
        if (now === before) continue
        amounts[seat.id] = (amounts[seat.id] ?? 0) + now - before
        changed = true
      }
      if (!changed) return
      return {
        sourceCard: cardId,
        countCardUse: false,
        flow: ownerSpecialEffect(cardId, holder.id, { kind: 'set-extra-data', key: OTHER_BEGGING_KEY, value: amounts, silent: true }),
      }
    },
  } satisfies Omit<CardListenerRegistration, 'id' | 'actions' | 'events'>
  return [
    { ...registration, id: `${cardId}-other-begging-received`, events: ['resource.moved'] },
    { ...registration, id: `${cardId}-begging-discarded`, actions: ['pay'] },
  ]
}
