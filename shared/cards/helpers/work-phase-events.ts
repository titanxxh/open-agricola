import type { GameEvent } from '../../contract/events'
import type { GameState, PlayerState } from '../../contract/types'
import { getFarmyardTilePositions, positionKey } from '../../domain/farmyard-geometry'
import { getUsedFarmyardTileKeys } from '../../domain/farmyard-usage'

export const getWorkPhaseEvents = (state: GameState): readonly GameEvent[] => {
  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const event = state.events[index]!
    if (event.round !== state.round) return []
    if (event.type === 'work.started') return state.events.slice(index + 1)
  }
  return []
}

export const countUnusedSpacesAtWorkStart = (state: GameState, player: PlayerState): number => {
  const used = getUsedFarmyardTileKeys(player)
  for (const event of [...getWorkPhaseEvents(state)].reverse()) {
    if (event.type === 'farm.spacesUsed') {
      for (const tile of event.newlyUsedTiles) if (tile.playerId === player.id) used.delete(positionKey(tile))
    } else if (event.type === 'farm.tilesRemoved') {
      for (const tile of event.removedTiles) if (tile.playerId === player.id) used.add(positionKey(tile))
    } else if (event.type === 'farm.terrainChanged' && event.playerId === player.id) {
      for (const change of event.changes) if (change.before && !change.after && !change.fieldCreated) used.add(positionKey(change))
    }
  }
  return getFarmyardTilePositions(player).filter(tile => !used.has(positionKey(tile))).length
}
