import { authoritativeCommandKey } from '../contract/authoritative-command'
import type { FarmTilePosition, InteractionCommand, InteractionFarmSelection, InteractionRequest, Resource } from '../contract/types'

export type InteractionSubmitChannel = 'resolveChoice' | 'commitSelection' | 'none'

export const interactionSubmitChannel = (
  kind: InteractionRequest['kind'],
): InteractionSubmitChannel => {
  switch (kind) {
    case 'farm-select':
    case 'selection':
    case 'resource-quantity-select':
    case 'resource-batch-exchange-select':
    case 'marketplace-select':
      return 'commitSelection'
    case 'card-draft':
    case 'solo-hand-selection':
    case 'engine-blocked':
      return 'none'
    default:
      return 'resolveChoice'
  }
}

export const waitInteractionInputCommands = (
  kind: InteractionRequest['kind'],
): InteractionCommand[] => {
  const channel = interactionSubmitChannel(kind)
  return channel === 'none' ? [] : [channel]
}

export const waitInteractionCommandsWithUndo = (
  kind: InteractionRequest['kind'],
  options: { includeAnytimeAction?: boolean } = {},
): InteractionCommand[] => {
  const commands: InteractionCommand[] = [
    ...waitInteractionInputCommands(kind),
    'undoStep',
    'undoAction',
  ]
  if (options.includeAnytimeAction) commands.push('takeAnytimeAction')
  return commands
}

const supportsTileRejection = (farm: InteractionFarmSelection): farm is Extract<InteractionFarmSelection, { farmType: 'plow' | 'stable' }> =>
  farm.farmType === 'plow' ||
  (farm.farmType === 'stable' && farm.maxSelections === 1 && !farm.specialStablePositions?.length)

export const projectUnrejectedTiles = (
  request: InteractionRequest, playerIndex: number, rejected: readonly string[],
): InteractionRequest => {
  if (!rejected.length || request.kind !== 'farm-select' || !supportsTileRejection(request.farm)) return request
  const { farm } = request
  const selectableTiles = farm.selectableTiles.filter(tile => {
    const payload = farm.farmType === 'plow' ? { tile } : { stables: [tile] }
    return !rejected.includes(authoritativeCommandKey('commitSelection', playerIndex, payload))
  })
  if (selectableTiles.length === farm.selectableTiles.length) return request
  return { ...request, farm: { ...farm, selectableTiles } }
}

const hasNone = (amounts: Partial<Resource>): boolean => Object.values(amounts).every(amount => !amount)

export const hasNoAnswer = (request: InteractionRequest): boolean => {
  switch (request.kind) {
    case 'engine-blocked':
      return true
    case 'resource-quantity-select':
      return request.requireAtLeastOne === true && hasNone(request.availableByResource)
    case 'resource-batch-exchange-select':
      return request.requireAtLeastOne === true && hasNone(request.discardAvailableByResource)
    case 'selection': {
      const { selection } = request
      const targets = selection.kind === 'farm-position' ? selection.selectablePositions : selection.selectableCards
      return targets.length < (selection.minSelections ?? 1)
    }
    case 'choice':
    case 'select-trigger': {
      const required = request.kind === 'choice' ? request.multiSelect?.minSelections ?? 1 : 1
      return request.options.filter(option => !option.disabled).length < required
    }
    default:
      return false
  }
}

export const responseOptionsExhausted = (
  request: InteractionRequest, playerIndex: number, rejected: readonly string[],
  rooms?: {
    singleRoomTiles: readonly FarmTilePosition[]
    canAffordMultipleRooms: (max: number) => boolean
  },
): boolean => {
  if (!rejected.length) return false
  if (request.kind === 'farm-select') {
    const { farm } = request
    if (farm.farmType === 'room') {
      if (!rooms) return false
      for (const tile of rooms.singleRoomTiles) {
        if (!rejected.includes(authoritativeCommandKey('commitSelection', playerIndex, { rooms: [tile] }))) return false
      }
      return !rooms.singleRoomTiles.length || farm.maxSelections <= 1 || !rooms.canAffordMultipleRooms(farm.maxSelections)
    }
    return supportsTileRejection(farm) && farm.selectableTiles.length === 0
  }
  if (request.kind !== 'choice' && request.kind !== 'select-trigger') return false
  if (request.kind === 'choice' && (request.multiSelect || request.structuredChoicePrefixes?.length)) return false
  return request.options.some(option => !option.disabled) && request.options.every(option => option.disabled ||
    rejected.includes(authoritativeCommandKey('choice', playerIndex, { value: option.value })))
}
