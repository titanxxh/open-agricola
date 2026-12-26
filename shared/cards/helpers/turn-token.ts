import type { ActionFlow, PlayerState, TurnScopeProjection } from '../../contract/types'
import { ACTION_SNAPSHOT_CARD_ID, readActionSnapshotExtraData, TURN_WINDOW_KEY, type TurnWindow } from './action-snapshot-state'

export const USED_THIS_TURN_KEY = 'usedTurnToken'

export const readTurnScopeToken = (player: PlayerState): number | undefined =>
  player.cardStates?.[ACTION_SNAPSHOT_CARD_ID]?.extraData?.token as number | undefined

export const isUsedThisTurn = (player: PlayerState, cardId: string, key = USED_THIS_TURN_KEY): boolean => {
  const token = readTurnScopeToken(player)
  return token !== undefined && player.cardStates?.[cardId]?.extraData?.[key] === token
}

export const markUsedThisTurnLeaf = (player: PlayerState, cardId: string, key = USED_THIS_TURN_KEY): ActionFlow | undefined => {
  const token = readTurnScopeToken(player)
  if (token === undefined) return
  return { type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-extra-data', key, value: token } }
}

const readSnapshotToken = (player: PlayerState, key: 'lastToken' | 'previousToken'): number =>
  readActionSnapshotExtraData<number>(player, key) ?? 0

const openingRecord = (precedingToken: number): string => `opening:${precedingToken}`

const readTurnOrGapRecord = (player: PlayerState): number | string => {
  const token = readTurnScopeToken(player)
  if (token !== undefined) return token
  if (!player.cardStates?.[ACTION_SNAPSHOT_CARD_ID]) return openingRecord(0)
  const lastToken = readSnapshotToken(player, 'lastToken')
  switch (readActionSnapshotExtraData<TurnWindow>(player, TURN_WINDOW_KEY)) {
    case 'opening': return openingRecord(lastToken)
    case 'closing': return lastToken
    default: return `gap:${lastToken}`
  }
}

export const isUsedThisTurnOrGap = (player: PlayerState, cardId: string, projection?: TurnScopeProjection, key = USED_THIS_TURN_KEY): boolean => {
  const used = player.cardStates?.[cardId]?.extraData?.[key]
  if (used === undefined) return false
  const inTurn = readTurnScopeToken(player) !== undefined
  if (!inTurn && projection?.playerId === player.id) return used === openingRecord(readSnapshotToken(player, 'lastToken'))
  const record = readTurnOrGapRecord(player)
  return used === record || (typeof record === 'number' && used === openingRecord(readSnapshotToken(player, 'previousToken')))
}

export const markUsedThisTurnOrGapLeaf = (player: PlayerState, cardId: string, key = USED_THIS_TURN_KEY): ActionFlow =>
  ({ type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-extra-data', key, value: readTurnOrGapRecord(player) } })
