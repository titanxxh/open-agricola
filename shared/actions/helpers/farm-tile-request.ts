import type { ActionDefinition, ActionExecutionResult, FarmTilePosition, InteractionRequest, PlayerState } from '../../contract/types'
import {
  buildFarmPositionSelectionRequest,
  parseFarmPositionKey,
  validateFarmPositionSelection,
} from '../../domain/farm-position-selection'

export type FarmTileSelection = {
  selectionKind: 'farm-position'
  selectableTiles: FarmTilePosition[]
  minSelections: number
  maxSelections: number
}

export const farmTileRequest = (
  { selectableTiles, minSelections, maxSelections }: FarmTileSelection,
  connectedTo?: FarmTilePosition[],
): InteractionRequest => ({
  kind: 'selection',
  selection: {
    kind: 'farm-position',
    selectablePositions: selectableTiles,
    minSelections,
    maxSelections,
    ...(connectedTo ? { connectedTo } : {}),
  },
  options: [{ value: 'confirm', labelKey: 'ui.interactionSelectionConfirm' }],
})

type RefreshedRequest = ReturnType<NonNullable<ActionDefinition['projectInteractionRequest']>>

export const blockedRequest = (actionId: string): RefreshedRequest =>
  ({ request: { kind: 'engine-blocked', actionId }, promptKey: 'ui.interactionEngineBlocked' })

export const refreshFarmTiles = (
  actionId: string,
  selection: FarmTileSelection,
  request: InteractionRequest = farmTileRequest(selection),
): RefreshedRequest =>
  selection.selectableTiles.length === 0
    ? blockedRequest(actionId)
    : { request, actionContextWrite: selection }

export const requestFarmTiles = (
  request: InteractionRequest,
  selection: FarmTileSelection,
  hintKey: string,
): ActionExecutionResult => ({
  type: 'request',
  request,
  promptKey: 'ui.interactionSelection',
  promptParams: { minSelections: selection.minSelections, maxSelections: selection.maxSelections, hintKey },
  extraData: { actionContextWrite: selection },
})

export const readFarmTiles = (
  player: PlayerState,
  selection: FarmTileSelection,
  payload: Record<string, unknown> | undefined,
): { ok: true; tiles: FarmTilePosition[] } | { ok: false; errorKey: string } => {
  const positions = payload?.positions
  if (!Array.isArray(positions)) return { ok: false, errorKey: 'log.action' }
  const validation = validateFarmPositionSelection({
    request: buildFarmPositionSelectionRequest(player, selection),
    positions,
  })
  if (!validation.ok) return { ok: false, errorKey: validation.error }
  return { ok: true, tiles: validation.positionStrings.flatMap(key => parseFarmPositionKey(key) ?? []) }
}
