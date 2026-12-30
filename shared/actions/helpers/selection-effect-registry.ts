import type { ActionFlow, FarmOperationResult, FarmTilePosition, GameState, PlayerState, ProtectedObservation } from '../../contract/types'
import type { EventSink } from '../../contract/events'

export type SelectionEffectContext = {
  player: PlayerState
  positions: string[]
  cards: string[]
  sourceCard: string | undefined
  state: GameState
  actionContext?: Record<string, unknown>
  eventSink?: EventSink
  reportProtectedObservation?: (observation: ProtectedObservation) => void
  recordFarmOperation?: (result: FarmOperationResult) => void
}

export type SelectionEffectHandler = (
  ctx: SelectionEffectContext,
) => ActionFlow | void

export type SelectionValidationHandler = (
  ctx: SelectionEffectContext,
) => string | void

export type SelectionCandidates = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
) => FarmTilePosition[] | undefined

const registry = new Map<string, SelectionEffectHandler>()
const validators = new Map<string, SelectionValidationHandler>()
const candidates = new Map<string, SelectionCandidates>()

export const registerSelectionEffect = (
  name: string,
  handler: SelectionEffectHandler,
) => {
  registry.set(name, handler)
}

export const registerSelectionValidator = (
  name: string,
  handler: SelectionValidationHandler,
) => {
  validators.set(name, handler)
}

export const registerSelectionCandidates = (
  name: string,
  handler: SelectionCandidates,
) => {
  candidates.set(name, handler)
}

export const currentSelectionCandidates = (
  name: string,
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): FarmTilePosition[] | undefined => candidates.get(name)?.(player, actionContext)

export const runSelectionEffect = (
  name: string,
  ctx: SelectionEffectContext,
): ActionFlow | void => {
  const handler = registry.get(name)
  if (!handler) return
  return handler(ctx)
}

export const validateSelectionEffect = (
  name: string,
  ctx: SelectionEffectContext,
): string | void => {
  const handler = validators.get(name)
  if (!handler) return
  return handler(ctx)
}
