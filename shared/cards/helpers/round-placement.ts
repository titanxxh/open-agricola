import type { PersonUseReceipt } from '../../contract/person-use'
import type { GameState, PlayerState, SupplyWorkerSource, WorkerRef } from '../../contract/types'
import { isInjectedAnytimeActionContext } from '../../engine/action-context-flags'
import { readActionSnapshotExtraData } from './action-snapshot'
import { ensureCardState } from './card-state'

const ROUND_PLACEMENT_CARD_ID = '__roundPlacement__'

export type RoundPlacementEntry = { spaceId: string; workerId: string; relocation?: true }
type ReturnHomePlacement = WorkerRef & { spaceId: string; disposition?: SupplyWorkerSource['disposition'] }

const currentPlacements = (state: GameState): ReturnHomePlacement[] =>
  state.actionSpaces.flatMap((space) => space.takenBy.map((worker) => ({
    ...worker,
    spaceId: space.id,
    disposition: state.players.find((player) => player.id === worker.playerId)
      ?.workers.find((entry) => entry.id === worker.workerId)?.supplyUse?.disposition,
  })))

export const recordReturnHomePlacements = (state: GameState): void => {
  const placements = currentPlacements(state)
  for (const player of state.players) {
    const cs = ensureCardState(player, ROUND_PLACEMENT_CARD_ID)
    cs.extraData = { ...cs.extraData, returnHomePlacements: placements.filter((entry) => entry.playerId === player.id) }
  }
}

export const getReturnHomePlacements = (state: GameState): ReturnHomePlacement[] => {
  const snapshots = state.players.map((player) =>
    player.cardStates?.[ROUND_PLACEMENT_CARD_ID]?.extraData?.returnHomePlacements as ReturnHomePlacement[] | undefined,
  )
  return snapshots.some((entries) => entries !== undefined)
    ? snapshots.flatMap((entries) => entries ?? []) : currentPlacements(state)
}

export const getReturningPersonPlacements = (state: GameState): ReturnHomePlacement[] =>
  getReturnHomePlacements(state).filter((entry) => !entry.synthetic && entry.disposition !== 'remove-from-game')

export const getRoundPlacementDetails = (player: PlayerState): RoundPlacementEntry[] =>
  (player.cardStates?.[ROUND_PLACEMENT_CARD_ID]?.extraData?.placements as RoundPlacementEntry[] | undefined) ?? []

export const withoutLastRoundPlacement = (
  player: PlayerState,
  spaceId: string,
  workerId: string,
): PlayerState => {
  const placements = getRoundPlacementDetails(player)
  const last = placements.at(-1)
  if (last?.spaceId !== spaceId || last.workerId !== workerId || last.relocation) return player
  const history = player.cardStates[ROUND_PLACEMENT_CARD_ID]!
  return {
    ...player,
    cardStates: {
      ...player.cardStates,
      [ROUND_PLACEMENT_CARD_ID]: {
        ...history,
        extraData: { ...history.extraData, placements: placements.slice(0, -1) },
      },
    },
  }
}

export const getRoundPlacementOrder = (player: PlayerState): string[] =>
  getRoundPlacementDetails(player).map(e => e.spaceId)

export const getLastWorkPhaseSpaceId = (state: GameState, player: PlayerState): string | undefined => state.events
  .filter(event => event.type === 'actionSpace.useStarted')
  .filter(event => event.round === state.round && event.workPhase && event.actorPlayerId === player.id)
  .at(-1)?.spaceId

export const getRoundPersonPlacementDetails = (player: PlayerState): RoundPlacementEntry[] =>
  getRoundPlacementDetails(player).filter((entry) => entry.relocation !== true)

export const getRoundPersonPlacementOrder = (player: PlayerState): string[] =>
  getRoundPersonPlacementDetails(player).map(({ spaceId }) => spaceId)

export const getSpaceUsePersonPlacementOrdinal = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): number | undefined => {
  const workerId = actionContext?.workerId ?? actionContext?.placedWorkerId
  if (typeof workerId !== 'string') return undefined
  const placements = getRoundPersonPlacementDetails(player)
  for (let index = placements.length - 1; index >= 0; index--) {
    if (placements[index]!.workerId === workerId) return index + 1
  }
  return undefined
}

export const isCurrentActionSecondPersonPlacement = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): boolean => {
  if (isInjectedAnytimeActionContext(actionContext)) return false
  const workerId = actionContext?.placedWorkerId ?? actionContext?.workerId
  if (typeof workerId === 'string') return getSpaceUsePersonPlacementOrdinal(player, { workerId }) === 2
  if (actionContext?.viaCardJump) return false
  const spaceId = actionContext?.targetSpaceId
  if (typeof spaceId === 'string') return getRoundPersonPlacementOrder(player).lastIndexOf(spaceId) === 1
  const placedWorkerId = readActionSnapshotExtraData<string>(player, 'placedWorkerId')
  return getSpaceUsePersonPlacementOrdinal(player, { placedWorkerId }) === 2
}

export function recordRoundPlacement(player: PlayerState, spaceId: string, workerId: string, relocation?: false): PersonUseReceipt
export function recordRoundPlacement(player: PlayerState, spaceId: string, workerId: string, relocation: true): undefined
export function recordRoundPlacement(
  player: PlayerState,
  spaceId: string,
  workerId: string,
  relocation = false,
): PersonUseReceipt | undefined {
  const cs = ensureCardState(player, ROUND_PLACEMENT_CARD_ID)
  const current = getRoundPlacementDetails(player)
  const placement: RoundPlacementEntry = { spaceId, workerId, ...(relocation ? { relocation: true } : {}) }
  cs.extraData = { ...(cs.extraData ?? {}), placements: [...current, placement] }
  return relocation ? undefined : { workerId, placementOrdinal: getRoundPersonPlacementDetails(player).length }
}

export const resetRoundPlacements = (player: PlayerState): void => {
  const cs = ensureCardState(player, ROUND_PLACEMENT_CARD_ID)
  cs.extraData = { ...(cs.extraData ?? {}), placements: [] }
  delete cs.extraData.returnHomePlacements
}
