import type { FarmOperationResult, FarmTilePosition, GameState, PlayerState } from '../../contract/types'
import type { EventSink } from '../../contract/events'
import { createDefaultRoomTiles, positionKey } from '../../domain/farmyard-geometry'
import { commitRoomRemoval } from '../../domain/room-construction'

const STARTING_ROOM_KEYS: ReadonlySet<string> = new Set(createDefaultRoomTiles(2).map(positionKey))

const isConnected = (tiles: readonly FarmTilePosition[]): boolean => {
  if (tiles.length === 0) return false
  const keys = new Set(tiles.map(positionKey))
  const seen = new Set([positionKey(tiles[0]!)])
  const frontier = [tiles[0]!]
  while (frontier.length > 0) {
    const { row, col } = frontier.pop()!
    for (const next of [{ row: row - 1, col }, { row: row + 1, col }, { row, col: col - 1 }, { row, col: col + 1 }]) {
      const key = positionKey(next)
      if (!keys.has(key) || seen.has(key)) continue
      seen.add(key)
      frontier.push(next)
    }
  }
  return seen.size === keys.size
}

/**
 * Rooms built during the game that can be returned: never a starting room, at least one room stays,
 * and the remaining home stays orthogonally connected.
 */
export const listReturnableBuiltRoomTiles = (player: Readonly<PlayerState>): FarmTilePosition[] =>
  player.roomTiles
    .filter((tile) => !STARTING_ROOM_KEYS.has(positionKey(tile)))
    .filter((tile) => isConnected(player.roomTiles.filter((room) => positionKey(room) !== positionKey(tile))))
    .map(({ row, col }) => ({ row, col }))
    .sort((a, b) => a.row - b.row || a.col - b.col)

/** Return one listed room; an animal kept there moves into the rest of the home. */
export const returnBuiltRoomTile = (
  state: GameState,
  player: PlayerState,
  tile: FarmTilePosition,
  sourceCardId: string,
  eventSink?: EventSink,
): FarmOperationResult | null => {
  if (!listReturnableBuiltRoomTiles(player).some((room) => positionKey(room) === positionKey(tile))) return null
  return commitRoomRemoval(state, player, [tile], sourceCardId, eventSink)
}
