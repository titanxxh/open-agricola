import { createActionSpaces } from '../actions'
import { coverActionSpace } from '../cards/action-space-cover'
import { createPlayerActionSpaces, getPlayerActionSpaceConfig } from '../cards/player-action-space'
import { restoreCardWorkerSpaces } from '../domain/card-worker-space'
import { createIrrigationActionSpaces } from '../irrigation/action-spaces'
import { createMoorActionSpaces } from '../moor/action-spaces'
import { createSeasonActionSpaces } from '../seasons/action-spaces'
import type { ActionDefinition, ActionSpace, GameState } from '../contract/types'
import { captureStateWithHistory } from './history-streams'
import { migrateLegacyDraft } from '../draft/legacy-draft'
import { migrateLegacyBirths } from './legacy-births'
import { rebuildLegacyClassicDecks } from './classic-deal-pool'

type ActionDefinitionLookup = (id: string) => (ActionDefinition & Pick<ActionSpace, 'coveredBy'>) | undefined

export function restoreSessionState(
  raw: GameState,
  lookup?: ActionDefinitionLookup,
  cloneBody?: <T>(body: T) => T,
): GameState {
  if (!Array.isArray(raw.players) || !Array.isArray(raw.actionSpaces)) throw new Error('Invalid Session recovery state')
  for (const player of raw.players) {
    if (!Array.isArray(player.minorHand) || !Array.isArray(player.occupationHand)) {
      throw new Error('Session recovery requires explicit card hands')
    }
  }
  const captured = migrateLegacyBirths(captureStateWithHistory(raw, cloneBody))
  const state: GameState = { ...captured,
    draft: migrateLegacyDraft(captured.draft) ?? captured.draft,
    log: captured.log.slice(),
    events: captured.events.slice(),
    publicEventArchive: captured.publicEventArchive.slice(),
  }
  if (state.cardEdition === 'classic' && state.ordinaryCardDecks === undefined) {
    state.ordinaryCardDecks = rebuildLegacyClassicDecks(state)
  }
  const dynamicSpaces = createPlayerActionSpaces(state)
  const workerSpaces = new Map(restoreCardWorkerSpaces(state.actionSpaces).map(space => [space.id, space]))
  const definitions = new Map([
    ...createActionSpaces(state.players.length),
    ...(state.enableFarmersOfTheMoor ? createMoorActionSpaces(state.players.length) : []),
    ...(state.enableIrrigation ? createIrrigationActionSpaces(state.players.length) : []),
    ...(state.enableThroughTheSeasons ? createSeasonActionSpaces(state.players.length) : []),
    ...dynamicSpaces,
    ...workerSpaces.values(),
  ].map(definition => [definition.id, definition]))
  for (const { id, coveredBy } of state.actionSpaces) {
    const definition = definitions.get(id)
    if (coveredBy && definition) coverActionSpace(definition, coveredBy)
  }
  const registeredDefinition = (stored: ActionSpace) => {
    const known = lookup?.(stored.id)
    return stored.coveredBy || known?.coveredBy ? undefined : known
  }
  state.actionSpaces = state.actionSpaces.flatMap(stored => {
    const original = raw.actionSpaces.find(space => space.id === stored.id)
    const workerSpace = workerSpaces.get(stored.id)
    const registered = getPlayerActionSpaceConfig(stored.id)
    const dynamic = registered && definitions.get(stored.id)
    const definition = dynamic ?? workerSpace ?? (original && typeof original.execute === 'function'
      ? original : registeredDefinition(stored) ?? definitions.get(stored.id))
    if (!definition) return []
    const space: ActionSpace = { ...stored,
      ...(workerSpace ? { nameKey: workerSpace.nameKey, descriptionKey: workerSpace.descriptionKey } : {}),
      canBeExecutedByPlayer: definition.canBeExecutedByPlayer,
      execute: definition.execute,
    }
    if (space.flow === undefined && definition.flow !== undefined) {
      space.flow = JSON.parse(JSON.stringify(definition.flow)) as ActionSpace['flow']
    }
    if (definition.originalActionCondition) space.originalActionCondition = definition.originalActionCondition
    if (definition.canBeOfferedByPlayer) space.canBeOfferedByPlayer = definition.canBeOfferedByPlayer
    if (definition.isAlreadySatisfied) space.isAlreadySatisfied = definition.isAlreadySatisfied
    if (definition.resolveChoice) space.resolveChoice = definition.resolveChoice
    if (definition.completeInternalChildren) space.completeInternalChildren = definition.completeInternalChildren
    if (definition.previewEffect) space.previewEffect = definition.previewEffect
    if (definition.flowFactory) space.flowFactory = definition.flowFactory
    if (definition.getBaseChoiceOptions) space.getBaseChoiceOptions = definition.getBaseChoiceOptions
    if (definition.costPreview) space.costPreview = definition.costPreview
    return [space]
  })
  for (const definition of dynamicSpaces) {
    if (!state.actionSpaces.some(space => space.id === definition.id)) state.actionSpaces.push(definition)
  }
  return state
}
