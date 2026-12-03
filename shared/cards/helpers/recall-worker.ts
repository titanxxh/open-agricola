import type { EventSink } from '../../contract/events'
import type { ActionSpace, GameState, PlayerState } from '../../contract/types'
import { findActionSpaceByWorker, removeWorkerRef } from '../../domain/space'
import { holdWorkerOnCard } from './card-held-workers'

type RecallOptions = {
  /** Park the recalled worker on this card instead of returning it home. */
  targetCardHold?: string
  eventSink?: EventSink
}

export const recallWorkerFromSpace = (
  state: GameState,
  player: PlayerState,
  space: ActionSpace,
  options: RecallOptions & { workerId?: string },
): boolean => {
  const removed = removeWorkerRef(state, space, player.id, options.workerId)
  if (!removed) return false

  if (options.targetCardHold) {
    const cardId = options.targetCardHold
    holdWorkerOnCard(player, cardId, removed.workerId)
    options.eventSink?.emit<'action.detailLogged'>({
      type: 'action.detailLogged', playerId: player.id, actionId: 'recall-placed-worker', detailParts: {},
      trigger: { workerMoveToCard: { workerId: removed.workerId, fromSpaceId: space.id, cardId } },
    })
  } else {
    options.eventSink?.emit<'worker.returned'>({
      type: 'worker.returned', to: 'home', workers: [{ playerId: player.id, workerId: removed.workerId }],
      trigger: { recallFromSpaceId: space.id },
    })
  }
  return true
}

/**
 * Recall a specific worker (identified by workerId) back home — or onto a
 * holding card if `options.targetCardHold` is set. Returns `true` when the
 * worker was found and recalled, `false` otherwise.
 *
 * Card listeners typically resolve the workerId via
 * `getRoundPlacementDetails(player)` or by inspecting `space.takenBy`, then
 * pass it here. Because a single space may host more than one of the player's
 * workers, identifying by workerId is unambiguous.
 */
export const recallWorkerById = (
  state: GameState,
  player: PlayerState,
  workerId: string,
  options?: RecallOptions,
): boolean => {
  const space = findActionSpaceByWorker(state, player.id, workerId)
  return space !== undefined && recallWorkerFromSpace(state, player, space, { ...options, workerId })
}
