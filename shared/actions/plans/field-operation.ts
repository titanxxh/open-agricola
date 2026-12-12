import { positionKey } from '../../domain/farm'
import { getLogicalFields, type LogicalField, type LogicalFieldSlot } from '../../cards/helpers/card-field'
import type { ActionFlow, FarmPositionSelectionTarget, FarmTilePosition, Field, PlayerState, Resource } from '../../contract/types'

export type FieldOperation =
  | { kind: 'replace'; from: 'grain' | 'vegetable'; fromAmount: number; to: 'grain' | 'vegetable'; toAmount: number }
  | { kind: 'remove-top'; amount: number; gain: Partial<Resource> }
  | { kind: 'discard-all' }
  | { kind: 'discard-crop-spaces' }
  | { kind: 'move'; amount: number; sourceCrops?: readonly Field['stacks'][number]['kind'][] }
  | { kind: 'move-destination'; amount: number; sourcePosition: string; sourceCrops?: readonly Field['stacks'][number]['kind'][] }

type TargetedOperation = Extract<FieldOperation, { kind: 'replace' | 'move' | 'move-destination' }>

const selectionTile = (field: LogicalField, slot: LogicalFieldSlot): FarmPositionSelectionTarget => ({
  ...slot.tile,
  ...(field.sourceCard ? { sourceCard: field.sourceCard, groupKey: field.groupKey, cardFieldSlot: slot.index } : {}),
})

export const fieldOperationTargets = (player: PlayerState, operation: TargetedOperation): FarmPositionSelectionTarget[] => {
  const fields = getLogicalFields(player)
  const emptyTargets = (crop: Field['stacks'][number]['kind']) => fields.flatMap(field => {
    if (field.stacks.length || (field.allowedCrops && !field.allowedCrops.includes(crop))) return []
    if (field.kind === 'farmyard') return [{ row: field.row, col: field.col }]
    const slot = field.slots[0]
    return slot ? [selectionTile(field, slot)] : []
  })
  return fields.flatMap(field => {
    const slot = [...field.slots].reverse().find(candidate => candidate.stack)
    if (!slot?.stack) return []
    const { kind, remaining } = slot.stack
    if (operation.kind === 'replace') {
      if (kind !== operation.from || remaining !== operation.fromAmount ||
          field.stacks.reduce((sum, stack) => sum + stack.remaining, 0) !== operation.fromAmount ||
          (field.allowedCrops && !field.allowedCrops.includes(operation.to))) return []
      return [selectionTile(field, slot)]
    }
    if (remaining <= operation.amount || (operation.sourceCrops && !operation.sourceCrops.includes(kind))) return []
    if (operation.kind === 'move-destination') {
      return positionKey(slot.tile) === operation.sourcePosition ? emptyTargets(kind) : []
    }
    return emptyTargets(kind).length ? [selectionTile(field, slot)] : []
  })
}

export const fieldOperationFlow = (sourceCard: string, operation: FieldOperation, tiles: FarmTilePosition[], maxSelections = 1, autoSingle = false): ActionFlow => ({
  type: 'leaf', actionId: 'field-operation', sourceCard,
  params: { operation, ...(autoSingle && tiles.length === 1 ? { position: positionKey(tiles[0]!) } : {}) },
  actionContext: { selectionKind: 'farm-position', selectableTiles: tiles, minSelections: 1, maxSelections },
})
