import type { ActionFlow, ActionSpace, GameState, PlayerState } from '../../contract/types'
import type { CardListenerRegistration } from '../card-listeners'
import { ownerSpecialEffect } from './action-space-tokens'
import { readCardExtraData } from './card-state'

const RECORD_KEY = 'roundRecord'
type RoundRecordValue = string | true | string[] | Record<string, string | number>
type RoundRecord<T extends RoundRecordValue> = { round: number; step: number; value: T }

const latestRecord = <T extends RoundRecordValue>(state: GameState, cardId: string): RoundRecord<T> | undefined =>
  state.players
    .flatMap(holder => readCardExtraData<RoundRecord<T>>(holder, cardId, RECORD_KEY) ?? [])
    .filter(record => record.round === state.round)
    .sort((left, right) => right.step - left.step)[0]

export const readRoundRecord = <T extends RoundRecordValue>(state: GameState, cardId: string): T | undefined =>
  latestRecord<T>(state, cardId)?.value

export const keepRoundRecord = <T extends RoundRecordValue>(state: GameState, cardId: string, holder: PlayerState, value: T): ActionFlow =>
  ownerSpecialEffect(cardId, holder.id, {
    kind: 'set-extra-data',
    key: RECORD_KEY,
    value: { round: state.round, step: (latestRecord(state, cardId)?.step ?? 0) + 1, value } satisfies RoundRecord<T>,
    silent: true,
  })

type LastSpaceByPlayer = Record<string, string>

export const readLastWorkPhaseSpace = (state: GameState, player: PlayerState, cardId: string): string | undefined =>
  readRoundRecord<LastSpaceByPlayer>(state, cardId)?.[player.id]

export const spaceUseRecordListener = <T extends RoundRecordValue>({ cardId, actionSpaces = 'all', record }: {
  cardId: string
  actionSpaces?: 'all' | string[]
  record: (kept: T | undefined, use: { state: GameState; actor: PlayerState; space: ActionSpace; useId: string }) => T | undefined
}): CardListenerRegistration => ({
  id: `${cardId}-space-use-record`,
  cardIds: [cardId],
  zones: ['hand', 'played'],
  actionSpaces,
  phases: ['before'],
  scope: 'any',
  mandatory: true,
  beforeAdmission: 'triggerOnly',
  handler: ({ state, player, ownerPlayer, triggerPlayer, space, actionSpaceUse }) => {
    if (!actionSpaceUse?.useId) return
    const value = record(readRoundRecord<T>(state, cardId),
      { state, actor: triggerPlayer ?? player, space, useId: actionSpaceUse.useId })
    if (value === undefined) return
    return { sourceCard: cardId, countCardUse: false, flow: keepRoundRecord(state, cardId, ownerPlayer ?? player, value) }
  },
})

export const lastWorkPhaseSpaceListener = (cardId: string): CardListenerRegistration => spaceUseRecordListener<LastSpaceByPlayer>({
  cardId,
  record: (last = {}, { state, actor, space }) => state.roundPhase === 'work' ? { ...last, [actor.id]: space.id } : undefined,
})
