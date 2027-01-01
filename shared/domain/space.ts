import type { ActionSpace, BlockedActionSpaceRef, GameState, WorkerRef } from '../contract/types'
import { isGuestWorkerId } from './guest-id'
import { emptyResources } from '../contract/state-constants'

export type ActionSpaceQueryState = Pick<GameState, 'actionSpaces'>

export const findActionSpaceById = (
  state: ActionSpaceQueryState,
  spaceId: string | null | undefined,
): ActionSpace | undefined => {
  if (!spaceId) return undefined
  return state.actionSpaces.find((space) => space.id === spaceId)
}

export const resolveExecutionSpace = (
  state: ActionSpaceQueryState,
  fallback: ActionSpace,
  actionContext?: Record<string, unknown>,
): ActionSpace => {
  const targetSpaceId = actionContext?.targetSpaceId
  if (typeof targetSpaceId !== 'string') return fallback
  return findActionSpaceById(state, targetSpaceId) ?? fallback
}

export const hasActionSpace = (
  state: ActionSpaceQueryState,
  spaceId: string,
): boolean =>
  findActionSpaceById(state, spaceId) !== undefined

export const filterActionSpacesByIds = (
  state: ActionSpaceQueryState,
  spaceIds: Iterable<string>,
): ActionSpace[] => {
  const wanted = new Set(spaceIds)
  return state.actionSpaces.filter((space) => wanted.has(space.id))
}

export const findActionSpaceByWorker = (
  state: ActionSpaceQueryState,
  playerId: string,
  workerId?: string,
): ActionSpace | undefined =>
  state.actionSpaces.find((space) =>
    space.takenBy.some((worker) =>
      !worker.synthetic && worker.playerId === playerId &&
      (workerId === undefined || worker.workerId === workerId),
    ),
  )

export const normalizeTakenBy = (value: unknown): WorkerRef[] =>
  Array.isArray(value) ? value as WorkerRef[] : []

export const createSyntheticActionSpace = (id: string): ActionSpace => ({
  id,
  nameKey: 'ui.interactionOptionalAction',
  descriptionKey: 'ui.interactionOptionalAction',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: () => true,
  execute: () => ({ type: 'ok' }),
  resources: { ...emptyResources },
  takenBy: [],
})

export const isSpaceOccupied = (s: ActionSpace): boolean =>
  s.takenBy.length > 0

export const canSpaceAcceptWorker = (s: ActionSpace): boolean => {
  if (s.maxOccupancy === null) return true
  const maxOccupancy = s.maxOccupancy ?? 1
  return s.takenBy.length < maxOccupancy
}

export const normalizeBlockedBy = (value: unknown): BlockedActionSpaceRef[] => {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): BlockedActionSpaceRef[] => {
    if (!entry || typeof entry !== 'object') return []
    const ref = entry as Partial<BlockedActionSpaceRef>
    if (
      typeof ref.playerId !== 'string' ||
      typeof ref.workerId !== 'string' ||
      typeof ref.sourceSpaceId !== 'string'
    ) {
      return []
    }
    return [{ playerId: ref.playerId, workerId: ref.workerId, sourceSpaceId: ref.sourceSpaceId }]
  })
}

export const isSpaceBlocked = (s: ActionSpace): boolean =>
  (s.blockedBy?.length ?? 0) > 0

export const addLinkedSpaceBlocks = (
  state: GameState,
  sourceSpace: ActionSpace,
  playerId: string,
  workerId: string,
): void => {
  if (!sourceSpace.linkedGroupId) return
  for (const space of state.actionSpaces) {
    if (space.id === sourceSpace.id) continue
    if (space.linkedGroupId !== sourceSpace.linkedGroupId) continue
    space.blockedBy = [
      ...(space.blockedBy ?? []).filter((block) =>
        block.playerId !== playerId || block.workerId !== workerId,
      ),
      { playerId, workerId, sourceSpaceId: sourceSpace.id },
    ]
  }
}

export const clearAllLinkedSpaceBlocks = (state: GameState): void => {
  for (const space of state.actionSpaces) {
    space.blockedBy = []
  }
}

export const spaceOccupantCount = (s: ActionSpace): number =>
  s.takenBy.length

export const spaceHasPlayer = (s: ActionSpace, playerId: string): boolean =>
  s.takenBy.some(t => t.playerId === playerId)

export const addWorkerRef = (s: ActionSpace, playerId: string, workerId: string): void => {
  s.takenBy.push(isGuestWorkerId(workerId) ? { playerId, workerId, guest: true } : { playerId, workerId })
}

export const addSyntheticLinkedOccupancyRef = (
  s: ActionSpace,
  playerId: string,
  linkedWorkerId: string,
  sourceCard: string,
): void => {
  s.takenBy.push({
    playerId,
    workerId: linkedWorkerId,
    synthetic: {
      kind: 'linked-occupancy',
      sourceCard,
      linkedWorkerId,
    },
  })
}

export const isSyntheticLinkedOccupancy = (
  ref: WorkerRef | undefined,
  match?: { sourceCard?: string; linkedWorkerId?: string },
): boolean => {
  if (ref?.synthetic?.kind !== 'linked-occupancy') return false
  if (match?.sourceCard !== undefined && ref.synthetic.sourceCard !== match.sourceCard) return false
  if (match?.linkedWorkerId !== undefined && ref.synthetic.linkedWorkerId !== match.linkedWorkerId) return false
  return true
}

export const releaseWorkerFromBoard = (state: ActionSpaceQueryState, playerId: string, workerId: string): void => {
  for (const space of state.actionSpaces) {
    space.takenBy = space.takenBy.filter(ref => ref.playerId !== playerId || (
      ref.synthetic ? !isSyntheticLinkedOccupancy(ref, { linkedWorkerId: workerId }) : ref.workerId !== workerId
    ))
    if (space.blockedBy?.length) {
      space.blockedBy = space.blockedBy.filter(block => block.playerId !== playerId || block.workerId !== workerId)
    }
  }
}

export const removeWorkerRef = (
  state: ActionSpaceQueryState,
  space: ActionSpace,
  playerId: string,
  workerId?: string,
): WorkerRef | null => {
  const worker = space.takenBy.find(ref =>
    !ref.synthetic && ref.playerId === playerId && (workerId === undefined || ref.workerId === workerId))
  if (!worker) return null
  releaseWorkerFromBoard(state, playerId, worker.workerId)
  return worker
}

export const isUseOfSpace = (actionContext: Record<string, unknown> | undefined, spaceId: string): boolean => {
  const location = actionContext?.sourceLocation as { kind?: unknown; spaceId?: unknown } | undefined
  return location?.kind === 'actionSpace' && location.spaceId === spaceId
}

export const enteringSpace = (actionContext: Record<string, unknown> | undefined, spaceId: string): Record<string, unknown> =>
  ({ ...actionContext, enteredSpaceId: spaceId })

export const isPartOfSpaceUse = (actionContext: Record<string, unknown> | undefined, spaceId: string): boolean =>
  actionContext?.enteredSpaceId === spaceId || isUseOfSpace(actionContext, spaceId)
