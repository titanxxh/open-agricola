import type { EventSink } from '../contract/events'
import type { FarmTilePosition, GameState, PlayerState } from '../contract/types'
import { reconcileOrdinaryHousePet } from './animal-zones'
import { commitFarmOperation, commitFirstAvailableRoom } from './farm-operations'
import { positionKey } from './farmyard-geometry'

/** Commit room geometry and its ordinary pet assignment before trailing rules run. */
export function commitRoomConstruction(
  state: GameState,
  player: PlayerState,
  positions: readonly FarmTilePosition[],
  sourceCardId?: string,
  eventSink?: EventSink,
  builder: PlayerState = player,
) {
  const receipt = commitFarmOperation(player, { kind: 'rooms', positions, sourceCardId }, eventSink, builder)
  reconcileOrdinaryHousePet(player, state)
  return receipt
}

export function commitFirstAvailableRoomConstruction(
  state: GameState,
  player: PlayerState,
  sourceCardId?: string,
  eventSink?: EventSink,
) {
  const receipt = commitFirstAvailableRoom(player, sourceCardId, eventSink)
  if (receipt) reconcileOrdinaryHousePet(player, state)
  return receipt
}

/** Return rooms to the supply; an animal kept in a returned room moves into a free remaining room. */
export function commitRoomRemoval(
  state: GameState,
  player: PlayerState,
  positions: readonly FarmTilePosition[],
  sourceCardId?: string,
  eventSink?: EventSink,
) {
  const removed = new Set(positions.map(positionKey))
  const displaced = Object.entries(player.houseAnimals ?? {}).filter(([key]) => removed.has(key))
  const receipt = commitFarmOperation(player, { kind: 'remove-rooms', positions, sourceCardId }, eventSink)
  if (displaced.length > 0) {
    const houseAnimals = Object.fromEntries(Object.entries(player.houseAnimals ?? {}).filter(([key]) => !removed.has(key)))
    for (const [, animal] of displaced) {
      const free = player.roomTiles.map(positionKey).find(key => houseAnimals[key] === undefined)
      if (free) houseAnimals[free] = animal
    }
    player.houseAnimals = houseAnimals
  }
  reconcileOrdinaryHousePet(player, state)
  return receipt
}
