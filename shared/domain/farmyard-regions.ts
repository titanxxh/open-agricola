import type { FarmTilePosition, Pasture, PlayerState } from '../contract/types'
import { getFarmyardTilePositions, positionKey } from './farmyard-geometry'
import { getPastureBorderKeys, getPlacementBlockedFarmyardSpaceKeys } from './farmyard-space-states'

type FencedRegionSource = Pick<PlayerState, 'farmyardExtensions' | 'farmyardSpaceStates' | 'farmTerrain' | 'fruitTrees' | 'mills'> & {
  roomTiles: readonly FarmTilePosition[]
  fields: readonly FarmTilePosition[]
}

export const regionKey = (tiles: readonly FarmTilePosition[]) => tiles.map(positionKey).sort().join('|')

const edgeBetweenTiles = (from: FarmTilePosition, to: FarmTilePosition) => {
  if (from.row === to.row) {
    const row = from.row
    if (to.col === from.col + 1) return `V-${row}-${to.col}`
    if (to.col === from.col - 1) return `V-${row}-${from.col}`
  }
  if (from.col === to.col) {
    const col = from.col
    if (to.row === from.row + 1) return `H-${to.row}-${col}`
    if (to.row === from.row - 1) return `H-${from.row}-${col}`
  }
  return null
}

const directions = [
  {
    dr: -1,
    dc: 0,
    edge: (row: number, col: number) => `H-${row}-${col}`,
  },
  {
    dr: 1,
    dc: 0,
    edge: (row: number, col: number) => `H-${row + 1}-${col}`,
  },
  {
    dr: 0,
    dc: -1,
    edge: (row: number, col: number) => `V-${row}-${col}`,
  },
  {
    dr: 0,
    dc: 1,
    edge: (row: number, col: number) => `V-${row}-${col + 1}`,
  },
]

const getKeysWithoutPasture = (player: FencedRegionSource): Set<string> => new Set([
  ...[...player.roomTiles, ...player.fields, ...player.farmTerrain ?? []].map(positionKey),
  ...getPlacementBlockedFarmyardSpaceKeys(player),
])

const boundaryEdges = (tiles: readonly FarmTilePosition[], closed: ReadonlySet<string>): string[] =>
  tiles.flatMap(({ row, col }) => directions
    .filter(({ dr, dc }) => !closed.has(positionKey({ row: row + dr, col: col + dc })))
    .map(({ edge }) => edge(row, col)))

export const getPhysicalEnclosingEdges = (tiles: readonly FarmTilePosition[]): string[] =>
  boundaryEdges(tiles, new Set(tiles.map(positionKey)))

export const getEnclosingEdges = (tiles: readonly FarmTilePosition[], player: FencedRegionSource): string[] => {
  const borderKeys = getPastureBorderKeys(player)
  if (borderKeys.size === 0) return getPhysicalEnclosingEdges(tiles)
  const keys = tiles.map(positionKey)
  const withoutPasture = getKeysWithoutPasture(player)
  return boundaryEdges(tiles, new Set(keys.some((key) => withoutPasture.has(key)) ? keys : [...keys, ...borderKeys]))
}

export const needsPhysicalFence = (tiles: readonly FarmTilePosition[], player: FencedRegionSource): boolean =>
  getEnclosingEdges(tiles, player).length > 0

export const computeFencedRegions = (
  edgeSet: Set<string>,
  player?: FencedRegionSource,
) => {
  const farmTiles = getFarmyardTilePositions(player)
  const farmTileKeys = new Set(farmTiles.map(positionKey))
  const borderKeys = player ? getPastureBorderKeys(player) : new Set<string>()
  const withoutPasture = player && borderKeys.size > 0 ? getKeysWithoutPasture(player) : borderKeys
  const visited = new Set<string>()
  const regions: { tiles: FarmTilePosition[]; fenced: boolean; bordered: boolean }[] = []
  for (const tile of farmTiles) {
    const tileKey = positionKey(tile)
    if (visited.has(tileKey) || borderKeys.has(tileKey)) continue
    const queue: FarmTilePosition[] = [tile]
    visited.add(tileKey)
    const tiles: FarmTilePosition[] = []
    let fenced = true
    let bordered = false
    while (queue.length > 0) {
      const current = queue.shift()
      if (!current) continue
      tiles.push(current)
      directions.forEach((dir) => {
        const next = {
          row: current.row + dir.dr,
          col: current.col + dir.dc,
        }
        const nextKey = positionKey(next)
        if (!farmTileKeys.has(nextKey)) {
          if (!edgeSet.has(dir.edge(current.row, current.col))) {
            fenced = false
          }
          return
        }
        const edgeId = edgeBetweenTiles(current, next)
        if (edgeId && edgeSet.has(edgeId)) return
        if (borderKeys.has(nextKey)) {
          bordered = true
          return
        }
        if (!visited.has(nextKey)) {
          visited.add(nextKey)
          queue.push(next)
        }
      })
    }
    if (bordered && tiles.some((entry) => withoutPasture.has(positionKey(entry)))) fenced = false
    regions.push({ tiles, fenced, bordered })
  }
  return regions
}

export const getPasturesClosedByBorders = (player: PlayerState): Pasture[] => {
  if (getPastureBorderKeys(player).size === 0) return []
  const known = new Set(player.pastures.map((pasture) => regionKey(pasture.tiles)))
  return computeFencedRegions(new Set(player.fenceSegments.map((segment) => segment.edge)), player)
    .filter((region) => region.fenced && region.bordered && !known.has(regionKey(region.tiles)))
    .map((region, index) => ({
      id: `pasture-${player.pastures.length + index + 1}`, tiles: region.tiles, animalType: null, animalCount: 0,
    }))
}
