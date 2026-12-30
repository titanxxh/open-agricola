import type { ActionDefinition, FarmOperationResult, FarmTilePosition, PlayerState } from '../../../contract/types'
import { writeCardExtraData, writePrivateCardData } from '../../../cards/helpers/card-state'
import {
  buildFarmPositionSelectionRequest,
  validateFarmPositionSelection,
} from '../../../domain/farm-position-selection'
import { blockedRequest } from '../../helpers/farm-tile-request'
import { currentSelectionCandidates, runSelectionEffect, validateSelectionEffect } from '../../helpers/selection-effect-registry'
import { buildFarmPositionSelectionInteraction } from '../../../domain/farmyard-interaction'
import { validateOccupationHandSelection } from '../../../domain/occupation-hand-selection'
import { describeTerrainSelection } from '../../../moor/terrain-flow'

const currentCandidates = (
  player: PlayerState,
  actionContext: Record<string, unknown> | undefined,
): { selectableTiles: FarmTilePosition[] } | undefined => {
  const effect = actionContext?.selectionEffect
  const selectableTiles = typeof effect === 'string' ? currentSelectionCandidates(effect, player, actionContext) : undefined
  return selectableTiles && { selectableTiles }
}

const readMinSelections = (actionContext: Record<string, unknown> | undefined): number =>
  (actionContext?.minSelections as number | undefined) ?? 1

const validateFarmPositions = (
  positions: string[],
  actionContext: Record<string, unknown> | undefined,
  player: PlayerState,
) => {
  const request = buildFarmPositionSelectionRequest(player, actionContext)
  if (!request.hasConstraints) return { ok: true as const, positionStrings: positions }
  return validateFarmPositionSelection({ request, positions })
}

export const selectionAction: ActionDefinition = {
  id: 'selection',
  nameKey: 'actions.selection.name',
  descriptionKey: 'actions.selection.description',
  roundAvailable: 1,
  gainPerRound: {},
  canBeExecutedByPlayer: (_state, player, context) =>
    currentCandidates(player, context?.actionContext)?.selectableTiles.length !== 0,
  previewEffect: ({ actionContext }) => describeTerrainSelection(actionContext),
  projectInteractionRequest: ({ player, actionContext, afterAnytime }, request) => {
    const current = afterAnytime ? currentCandidates(player, actionContext) : undefined
    if (!current || request.kind !== 'selection') return { request }
    if (current.selectableTiles.length < readMinSelections(actionContext)) return blockedRequest('selection')
    return {
      request: { ...request, selection: buildFarmPositionSelectionInteraction(player, { ...actionContext, ...current }) },
      actionContextWrite: current,
    }
  },
  execute: ({ player, actionContext }) => {
    const current = currentCandidates(player, actionContext)
    const kind = (actionContext?.selectionKind as string | undefined) ?? 'farm-position'
    const promptKey =
      kind === 'occupation-hand'
        ? 'ui.interactionOccupationHand'
        : 'ui.interactionSelection'
    const maxSelections = (actionContext?.maxSelections as number) ?? 1
    const minSelections = readMinSelections(actionContext)
    return {
      type: 'request',
      request: {
        kind: 'selection',
        selection: kind === 'occupation-hand'
          ? { kind: 'occupation-hand', selectableCards: player.occupationHand, maxSelections, minSelections }
          : buildFarmPositionSelectionInteraction(player, { ...actionContext, ...current }),
        options: [{ value: 'confirm', labelKey: 'ui.interactionSelectionConfirm' }],
      },
      promptKey,
      promptParams: { maxSelections, minSelections },
      ...(current ? { extraData: { actionContextWrite: current } } : {}),
    }
  },
  resolveChoice: ({
    player,
    sourceCard,
    actionContext,
    state,
    eventSink,
    reportProtectedObservation,
  }, choice, payload) => {
    if (choice === 'cancel') return { type: 'fail', errorKey: 'log.action', recoverable: true }

    const payloadPositions = (payload as { positions?: string[] } | undefined)?.positions
    const payloadCards = (payload as { cards?: string[] } | undefined)?.cards
    let positions = Array.isArray(payloadPositions)
      ? payloadPositions
      : []
    const cards = Array.isArray(payloadCards) ? payloadCards : []
    const kind = (actionContext?.selectionKind as string | undefined) ?? 'farm-position'
    if (kind === 'farm-position') {
      const validation = validateFarmPositions(positions, actionContext, player)
      if (!validation.ok) return { type: 'fail', errorKey: validation.error, recoverable: true }
      positions = validation.positionStrings
    }
    if (kind === 'occupation-hand') {
      const validation = validateOccupationHandSelection({ cards, hand: player.occupationHand,
        minSelections: readMinSelections(actionContext),
        maxSelections: actionContext?.maxSelections as number | undefined })
      if (!validation.ok) return { type: 'fail', errorKey: validation.error, recoverable: true }
    }
    const effect = actionContext?.selectionEffect as string | undefined
    if (effect) {
      const validationError = validateSelectionEffect(effect, {
        player,
        positions,
        cards,
        sourceCard,
        state,
        actionContext,
        reportProtectedObservation,
      })
      if (validationError) return { type: 'fail', errorKey: validationError, recoverable: true }
    }

    if (sourceCard) {
      const stored = cards.length > 0 ? cards : positions
      if (kind === 'occupation-hand') writePrivateCardData(player, sourceCard, 'selectedPositions', stored)
      else writeCardExtraData(player, sourceCard, 'selectedPositions', stored)
    }

    const extraData: Record<string, unknown> = { selectedPositions: positions }
    const farmOperations: FarmOperationResult[] = []
    if (kind === 'occupation-hand' || cards.length > 0) extraData.selectedCards = cards
    if (effect) {
      const followup = runSelectionEffect(effect, {
        player,
        positions,
        cards,
        sourceCard,
        state,
        actionContext,
        eventSink,
        reportProtectedObservation,
        recordFarmOperation: result => farmOperations.push(result),
      })
      if (followup) {
        return { type: 'flow', flow: followup, extraData, ...(farmOperations.length ? { farmOperations } : {}) }
      }
    }

    return { type: 'ok', extraData, ...(farmOperations.length ? { farmOperations } : {}) }
  },
}
