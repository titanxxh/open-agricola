import type { FarmOperationResult, FarmTilePosition, PlayerState } from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { commitFarmOperation } from '../../domain/farm-operations'
import { positionKey } from '../../domain/farm'
import { getFarmyardFields } from './card-field'

/** Empty farmyard field tiles that a card may return to the general supply. Card Fields are not tiles. */
export const listReturnableEmptyFieldTiles = (player: Readonly<PlayerState>): FarmTilePosition[] =>
  getFarmyardFields(player as PlayerState)
    .filter((field) => field.stacks.length === 0)
    .map(({ row, col }) => ({ row, col }))

/** Return one empty farmyard field tile; a sown or missing field is left unchanged. */
export const returnEmptyFieldTile = (
  player: PlayerState,
  tile: FarmTilePosition,
  sourceCardId: string,
  eventSink?: EventSink,
): FarmOperationResult | null => {
  if (!listReturnableEmptyFieldTiles(player).some((field) => positionKey(field) === positionKey(tile))) return null
  return commitFarmOperation(player, { kind: 'remove-fields', positions: [tile], sourceCardId }, eventSink)
}

/** A copy of the player with that field returned, for checking what the freed farmyard allows. */
export const previewWithoutFieldTile = (player: Readonly<PlayerState>, tile: FarmTilePosition): PlayerState => {
  const preview = structuredClone(player) as PlayerState
  commitFarmOperation(preview, { kind: 'remove-fields', positions: [tile] })
  return preview
}
