import type { ActionSpace, GameState, GuestPlacementScope, GuestRecord, PlayerState } from '../contract/types'
import { getCardHeldWorkerIds } from '../cards/helpers/card-held-workers'
import { guestWorkerId, guestWorkerIndex } from './guest-id'
import { isWorkerOnAnySpace } from './player'

export { isGuestWorkerId } from './guest-id'

export type GuestGrant = {
  sourceCardId: string
  round: number
  where?: GuestPlacementScope
}

export const readGuestPlacementScope = (value: unknown): GuestPlacementScope | undefined | null => {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || !('kind' in value)) return null
  if (value.kind === 'accumulation') return { kind: 'accumulation' }
  if (value.kind !== 'spaces' || !('spaceIds' in value) || !Array.isArray(value.spaceIds)) return null
  const spaceIds = value.spaceIds.filter((id): id is string => typeof id === 'string')
  return spaceIds.length === value.spaceIds.length ? { kind: 'spaces', spaceIds } : null
}

const nextGuestId = (player: PlayerState): string =>
  guestWorkerId(Math.max(0, ...(player.guests ?? []).map((guest) => guestWorkerIndex(guest.id))) + 1)

export const grantGuest = (player: PlayerState, grant: GuestGrant): GuestRecord => {
  const guest: GuestRecord = {
    id: nextGuestId(player),
    sourceCardId: grant.sourceCardId,
    round: grant.round,
    ...(grant.where ? { where: grant.where } : {}),
  }
  player.guests = [...(player.guests ?? []), guest]
  return guest
}

export const dispatchableGuests = (state: GameState, player: PlayerState): GuestRecord[] => {
  const guests = (player.guests ?? []).filter((guest) => guest.round === state.round && !guest.dispatched)
  if (guests.length === 0) return guests
  const held = getCardHeldWorkerIds(player)
  return guests.filter((guest) => !held.has(guest.id) && !isWorkerOnAnySpace(state, player.id, guest.id))
}

export const findDispatchableGuest = (state: GameState, player: PlayerState, guestId: unknown): GuestRecord | undefined =>
  typeof guestId === 'string' ? dispatchableGuests(state, player).find((guest) => guest.id === guestId) : undefined

export const voidGuest = (state: GameState, player: PlayerState, guestId: unknown): GuestRecord | undefined => {
  const guest = findDispatchableGuest(state, player, guestId)
  if (guest) player.guests = (player.guests ?? []).filter((entry) => entry !== guest)
  return guest
}

export const returnGuests = (state: GameState): { playerId: string; guest: GuestRecord }[] => {
  const voided: { playerId: string; guest: GuestRecord }[] = []
  for (const player of state.players) {
    const leaving = (player.guests ?? []).filter((guest) => guest.round <= state.round)
    if (leaving.length === 0) continue
    player.guests = (player.guests ?? []).filter((guest) => guest.round > state.round)
    for (const guest of leaving) if (!guest.dispatched) voided.push({ playerId: player.id, guest })
  }
  return voided
}

const isAccumulationSpace = (space: ActionSpace): boolean =>
  Object.values(space.gainPerRound ?? {}).some((amount) => (amount ?? 0) > 0)

export const guestMayEnter = (where: GuestPlacementScope | undefined, space: ActionSpace): boolean => {
  if (!where) return true
  return where.kind === 'spaces' ? where.spaceIds.includes(space.id) : isAccumulationSpace(space)
}

export const isWorkEndWindowOpen = (state: Pick<GameState, 'round' | 'roundPhase' | 'workEndWindowRound'>): boolean =>
  state.roundPhase === 'work' && state.workEndWindowRound === state.round
