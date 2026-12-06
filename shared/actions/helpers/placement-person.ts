import type {
  ActionSpace, GameState, PlayerState, SupplyWorkerSource,
} from '../../contract/types'
import { findDispatchableGuest, guestMayEnter } from '../../domain/guests'
import { findSupplyWorker } from '../../domain/supply-workers'
import { findActionSpaceByWorker } from '../../domain/space'

export type PlacementPerson = {
  needsTarget?: true
  claim?: () => void
  allowsSpace?: (space: ActionSpace) => boolean
  enter: (space: ActionSpace) => string | undefined
  placed?: () => Record<string, unknown> | undefined
  ownsUse?: true
}

export type PlacementPersonInput = {
  state: GameState
  player: PlayerState
  actionContext: Record<string, unknown> | undefined
  sourceCard: string | undefined
}

export type PlacementPersonSource = (input: PlacementPersonInput) => PlacementPerson | undefined

const readSupplySource = (
  context: Record<string, unknown> | undefined,
): SupplyWorkerSource | undefined => {
  const source = context?.workerSource
  if (!source || typeof source !== 'object' || !('kind' in source) || source.kind !== 'supply') return
  if (!('disposition' in source) || (
    source.disposition !== 'return-to-supply' && source.disposition !== 'remove-from-game'
  )) return
  if ('workerId' in source && typeof source.workerId !== 'string') return
  return source as SupplyWorkerSource
}

const supplyPerson: PlacementPersonSource = ({ state, player, actionContext, sourceCard }) => {
  const source = readSupplySource(actionContext)
  if (!source) return
  const workerId = typeof actionContext?.supplyWorkerId === 'string' ? actionContext.supplyWorkerId : source.workerId
  const worker = findSupplyWorker(player, sourceCard, workerId)
  if (!worker) return
  return {
    claim: () => {
      if (actionContext) actionContext.supplyWorkerId = worker.id
      worker.supplyUse = {
        sourceCard,
        disposition: source.disposition,
        status: 'pending',
        returnRound: state.round,
      }
    },
    enter: () => findActionSpaceByWorker(state, player.id, worker.id) === undefined ? worker.id : undefined,
    placed: () => {
      if (worker.supplyUse) worker.supplyUse.status = 'temporary'
      return { trueAction: true }
    },
  }
}

const guestPerson: PlacementPersonSource = ({ state, player, actionContext, sourceCard }) => {
  const source = actionContext?.workerSource
  if (!source || typeof source !== 'object' || !('guestId' in source)) return
  const guest = findDispatchableGuest(state, player, source.guestId)
  if (!guest) return
  return {
    needsTarget: true,
    ...(sourceCard === undefined || sourceCard === guest.sourceCardId ? { ownsUse: true as const } : {}),
    allowsSpace: (space) => guestMayEnter(guest.where, space),
    enter: () => guest.id,
    placed: () => {
      guest.dispatched = true
      return { workerSource: source }
    },
  }
}

const placementPersonSources: Record<string, PlacementPersonSource> = {
  supply: supplyPerson,
  guest: guestPerson,
}

export const declaresPlacementPerson = (actionContext: Record<string, unknown> | undefined): boolean =>
  actionContext?.workerSource !== undefined

export const resolvePlacementPerson = (input: PlacementPersonInput): PlacementPerson | undefined => {
  const source = input.actionContext?.workerSource
  if (!source || typeof source !== 'object' || !('kind' in source) || typeof source.kind !== 'string') return
  return Object.hasOwn(placementPersonSources, source.kind) ? placementPersonSources[source.kind]!(input) : undefined
}
