import { getExtraRoomCapacity, spentExtraTurns } from '../cards/card-effects'
import type { GameState, PlayerState } from '../contract/types'
import {
  getBorrowedFenceCount,
  getFenceCount,
  getPalisadeCount,
} from './fence-segments'
import { dispatchableGuests } from './guests'
import { familySize, getFamilyTokenLimit, workersAvailable } from './player'
import {
  getAvailableStableSupplyCount,
  getOwnOrdinaryFenceBuildLimit,
  getStableSupplyLimit,
} from './supply-tokens'

export type PlayerPanelSupplySummary = {
  family: { used: number; limit: number }
  workers?: { available: number }
  guests?: { pending: number }
  rooms: { count: number }
  housingCapacity: { value: number }
  fence: { used: number; limit: number }
  stable: { used: number; limit: number }
}

export const getFarmFenceSegmentCount = (player: PlayerState): number =>
  getFenceCount(player) + getPalisadeCount(player)

export const getEffectiveFarmFenceSegmentLimit = (player: PlayerState): number =>
  getOwnOrdinaryFenceBuildLimit(player) +
  getBorrowedFenceCount(player) +
  getPalisadeCount(player)

export const getEffectiveHousingCapacity = (player: PlayerState): number =>
  player.rooms + getExtraRoomCapacity(player)

export const getPlayerPanelSupplySummary = (
  state: GameState,
  player: PlayerState,
): PlayerPanelSupplySummary => {
  const stableLimit = getStableSupplyLimit(player)
  const pendingGuests = dispatchableGuests(state, player).filter(guest => spentExtraTurns(player, guest.id) === 0).length
  return {
    family: { used: familySize(player), limit: getFamilyTokenLimit(player) },
    workers: { available: workersAvailable(state, player) },
    ...(pendingGuests > 0 ? { guests: { pending: pendingGuests } } : {}),
    rooms: { count: player.rooms },
    housingCapacity: { value: getEffectiveHousingCapacity(player) },
    fence: {
      used: getFarmFenceSegmentCount(player),
      limit: getEffectiveFarmFenceSegmentLimit(player),
    },
    stable: {
      used: Math.max(0, stableLimit - getAvailableStableSupplyCount(state, player)),
      limit: stableLimit,
    },
  }
}
