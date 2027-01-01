import type {
  ActionDefinition,
  ActionExecutionResult,
  ActionMutationContext,
  InteractionFarmSelection,
  PlayerState,
  Resource,
} from '../../../contract/types'
import { canTakeCanalAway, getCanalEdgesAfterRemoval, rerouteCanals, validateCanalNetwork } from '../../../domain/canals'
import { commitFarmOperation } from '../../../domain/farm-operations'
import { readStringEdges } from '../../helpers/canal-edges'

type CanalSelection = Extract<InteractionFarmSelection, { farmType: 'canal' }>

const placesAgain = (actionContext?: Record<string, unknown>): boolean => actionContext?.placeAgain === true

const removalSelection = (player: PlayerState, actionContext?: Record<string, unknown>): CanalSelection => {
  const selectableEdges = [...player.canals ?? []]
  const max = typeof actionContext?.max === 'number' ? Math.max(0, Math.floor(actionContext.max)) : selectableEdges.length
  return { farmType: 'canal', step: 'remove', selectableEdges, maxSelections: Math.min(max, selectableEdges.length) }
}

const replacementSelection = (player: PlayerState, removedEdges: string[]): CanalSelection => ({
  farmType: 'canal',
  step: 'replace',
  selectableEdges: getCanalEdgesAfterRemoval(player, removedEdges),
  minSelections: removedEdges.length,
  maxSelections: removedEdges.length,
  removedEdges,
})

const request = (farm: CanalSelection): Extract<ActionExecutionResult, { type: 'request' }> => ({
  type: 'request',
  request: { kind: 'farm-select', farm, options: [{ value: 'confirm', labelKey: 'ui.interactionCanalConfirm' }] },
  promptKey: farm.step === 'replace' ? 'ui.interactionCanalReplaceSelect' : 'ui.interactionCanalRemoveSelect',
})

const isPick = (edges: readonly string[], { selectableEdges, minSelections = 1, maxSelections }: CanalSelection): boolean =>
  edges.length >= minSelections && edges.length <= maxSelections
  && new Set(edges).size === edges.length && edges.every(edge => selectableEdges.includes(edge))

const rewardFor = (actionContext: Record<string, unknown> | undefined, count: number): Partial<Resource> =>
  Object.fromEntries(Object.entries(actionContext?.gainPerCanal ?? {})
    .flatMap(([key, amount]) => typeof amount === 'number' && amount > 0 ? [[key, amount * count]] : []))

const reroute = (context: ActionMutationContext, removed: string[], placed: string[]): ActionExecutionResult => {
  const { player, sourceCard, actionContext, eventSink } = context
  const canals = rerouteCanals(player.canals ?? [], removed, placed)
  const validation = validateCanalNetwork(player, canals)
  if (!validation.ok) return { type: 'fail', errorKey: validation.code, recoverable: true }
  const farmOperation = commitFarmOperation(player, {
    kind: 'reroute-canals', canals, edges: [...removed, ...placed], sourceCardId: sourceCard,
  }, eventSink)
  eventSink?.emit<'farm.canalsRerouted'>({
    type: 'farm.canalsRerouted',
    actorPlayerId: player.id,
    targetPlayerId: player.id,
    sourceActionId: 'reroute-canals',
    ...(sourceCard ? { sourceCardId: sourceCard } : {}),
    removed,
    placed,
  })
  const reward = placed.length === 0 ? rewardFor(actionContext, removed.length) : {}
  return Object.keys(reward).length > 0
    ? { type: 'flow', farmOperations: [farmOperation], flow: { type: 'leaf', actionId: 'gain', sourceCard, params: reward } }
    : { type: 'ok', farmOperations: [farmOperation] }
}

export const rerouteCanalsAction: ActionDefinition = {
  id: 'reroute-canals',
  nameKey: 'actions.reroute-canals.name',
  descriptionKey: 'actions.reroute-canals.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player, context) => placesAgain(context?.actionContext)
    ? removalSelection(player, context?.actionContext).maxSelections > 0
    : canTakeCanalAway(player),
  execute: ({ player, actionContext }) => request(removalSelection(player, actionContext)),
  resolveChoice: (context, choice, payload) => {
    const { player, actionContext } = context
    const edges = choice === 'confirm' ? readStringEdges(payload) : undefined
    const removed = readStringEdges(actionContext?.farmPayload)
    const selection = removed ? replacementSelection(player, removed) : removalSelection(player, actionContext)
    if (!edges || !isPick(edges, selection)) {
      const tooMany = edges !== undefined && edges.length > selection.maxSelections
      return { type: 'fail', errorKey: edges?.length === 0 ? 'NO_SELECTION' : tooMany ? 'TOO_MANY_CANALS' : 'INVALID_EDGE', recoverable: true }
    }
    if (removed) return reroute(context, removed, edges)
    if (!placesAgain(actionContext)) return reroute(context, edges, [])
    return { ...request(replacementSelection(player, edges)), extraData: { actionContextWrite: { farmPayload: { edges } } } }
  },
}
