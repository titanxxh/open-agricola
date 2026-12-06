import type { ActionFlow, PlayerState, TurnScopeProjection } from '../../contract/types'
import { ACTION_SNAPSHOT_CARD_ID, readActionSnapshotExtraData } from './action-snapshot-state'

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

const readTurnOrGapToken = (player: PlayerState): number | string =>
  readTurnScopeToken(player) ?? `gap:${readActionSnapshotExtraData<number>(player, 'lastToken') ?? 0}`

export const isUsedThisTurnOrGap = (player: PlayerState, cardId: string, projection?: TurnScopeProjection, key = USED_THIS_TURN_KEY): boolean => {
  const previewsNextTurn = readTurnScopeToken(player) === undefined && projection?.playerId === player.id
  return !previewsNextTurn && player.cardStates?.[cardId]?.extraData?.[key] === readTurnOrGapToken(player)
}

export const markUsedThisTurnOrGapLeaf = (player: PlayerState, cardId: string, key = USED_THIS_TURN_KEY): ActionFlow =>
  ({ type: 'leaf', actionId: 'special-effect', sourceCard: cardId, params: { kind: 'set-extra-data', key, value: readTurnOrGapToken(player) } })
