import type { CardListenerContext } from '../card-listeners'
import { positionKey } from '../../domain/farmyard-geometry'
import { computeFencedRegions } from '../../domain/farmyard-regions'
import type { FarmOperationResult, FarmTilePosition, Pasture } from '../../contract/types'
import type { FarmyardTileUsage } from '../../contract/events'
import { getActionFarmOperations } from './farmyard-events'

export const hasFenceBuiltEvent = (context: CardListenerContext): boolean =>
  (context.actionEvents ?? context.transactionEvents).some((event) => {
    if (event.type !== 'farm.fenceBuilt') return false
    const fences = (event as { fences?: unknown }).fences
    return Array.isArray(fences) && fences.length > 0
  })

export const hasOrdinaryFenceBuiltEvent = (context: CardListenerContext): boolean =>
  (context.actionEvents ?? context.transactionEvents).some((event) => {
    if (event.type !== 'farm.fenceBuilt') return false
    const edges = (event as { newFenceEdges?: unknown }).newFenceEdges
    return Array.isArray(edges) && edges.length > 0
  })

export const countNewFenceEdges = (context: CardListenerContext): number => {
  const operations = getActionFarmOperations(context)
  if (operations !== undefined) return operations.reduce((total, operation) => {
    if (operation.kind !== 'fence') return total
    const previous = new Set(operation.before.fenceSegments.map(segment => segment.edge))
    return total + operation.after.fenceSegments.filter(segment => segment.type === 'fence' && !previous.has(segment.edge)).length
  }, 0)
  const builder = context.triggerPlayer ?? context.player
  return (context.actionEvents ?? []).reduce((total, event) => {
    if (!('schemaVersion' in event) || event.type !== 'farm.fenceBuilt'
      || event.actorPlayerId !== builder.id) return total
    return total + (event.newFenceEdges?.length ?? 0)
  }, 0)
}

export const getActionNewlyEnclosedPastureTiles = (context: CardListenerContext): FarmyardTileUsage[] => {
  const operations = getActionFarmOperations(context)
  if (operations !== undefined) return operations.flatMap(operation => {
    if (operation.kind !== 'fence') return []
    const previous = new Set(operation.before.pastures.flatMap(pasture => pasture.tiles ?? []).map(positionKey))
    return operation.after.pastures.flatMap(pasture => pasture.tiles ?? [])
      .filter(tile => !previous.has(positionKey(tile))).map(tile => ({ ...tile, playerId: operation.playerId }))
  })
  const builder = context.triggerPlayer ?? context.player
  return (context.actionEvents ?? []).flatMap(event =>
    'schemaVersion' in event && event.type === 'farm.fenceBuilt' && event.actorPlayerId === builder.id
      ? event.newlyEnclosedPastureTiles : [])
}

export const newlyEnclosedPastures = (before: FarmOperationResult['before'], after: Pick<Pasture, 'tiles'>[]) => {
  const edges = new Set(before.fenceSegments.map(segment => segment.edge))
  const previous = new Set(computeFencedRegions(edges, before).flatMap(region => region.fenced ? region.tiles.map(positionKey) : []))
  return after.filter(({ tiles }) => tiles?.length && tiles.every(tile => !previous.has(positionKey(tile))))
}

export const getActionNewlyEnclosedPastures = (context: CardListenerContext): FarmTilePosition[][] => {
  const operations = getActionFarmOperations(context)
  if (operations !== undefined) return operations.flatMap(operation =>
    operation.kind === 'fence' && operation.playerId === context.player.id
      ? newlyEnclosedPastures(operation.before, operation.after.pastures).map(pasture => pasture.tiles)
      : [])
  return (context.actionEvents ?? []).flatMap(event => {
    if (!('schemaVersion' in event) || event.type !== 'farm.fenceBuilt' || event.actorPlayerId !== context.player.id) return []
    const isEnclosed = (tile: unknown): tile is FarmTilePosition =>
      !!tile && typeof tile === 'object' && 'row' in tile && 'col' in tile &&
      event.newlyEnclosedPastureTiles.some(({ row, col }) => row === tile.row && col === tile.col)
    return (event.newPastures ?? []).flatMap(({ tiles }) => tiles?.length && tiles.every(isEnclosed) ? [tiles] : [])
  })
}
