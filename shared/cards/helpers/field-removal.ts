import type { FarmOperationResult, FarmTilePosition, PlayerState } from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { commitFarmOperation } from '../../domain/farm-operations'
import { positionKey } from '../../domain/farm'
import { getFarmyardFields } from './card-field'

export const listReturnableEmptyFieldTiles = (player: Readonly<PlayerState>): FarmTilePosition[] =>
  getFarmyardFields(player as PlayerState)
    .filter((field) => field.stacks.length === 0)
    .map(({ row, col }) => ({ row, col }))

export const returnEmptyFieldTile = (
  player: PlayerState,
  tile: FarmTilePosition,
  sourceCardId: string,
  eventSink?: EventSink,
): FarmOperationResult | null => {
  if (!listReturnableEmptyFieldTiles(player).some((field) => positionKey(field) === positionKey(tile))) return null
  const key = positionKey(tile)
  const spaces = player.farmyardSpaceStates ?? []
  const states = spaces.filter(space => space.kind !== 'field-goods-token' || space.spaceKey !== key)
  if (states.length !== spaces.length) {
    commitFarmOperation(player, { kind: 'space-states', positions: [tile], states, sourceCardId }, eventSink)
  }
  return commitFarmOperation(player, { kind: 'remove-fields', positions: [tile], sourceCardId }, eventSink)
}

export const previewWithoutFieldTile = (player: Readonly<PlayerState>, tile: FarmTilePosition): PlayerState => {
  const preview = structuredClone(player) as PlayerState
  commitFarmOperation(preview, { kind: 'remove-fields', positions: [tile] })
  return preview
}
