import type { PlayerState } from '../../contract/types'

export const ACTION_SNAPSHOT_CARD_ID = '__actionSnapshot__'
export const TURN_WINDOW_KEY = 'turnWindow'
export type TurnWindow = 'opening' | 'closing'

export const readActionSnapshotExtraData = <T>(
  player: PlayerState,
  key: string,
): T | undefined =>
  player.cardStates?.[ACTION_SNAPSHOT_CARD_ID]?.extraData?.[key] as T | undefined
