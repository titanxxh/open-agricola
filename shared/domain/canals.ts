import { CANAL_SUPPLY } from '../contract/irrigation'
import type { FarmTilePosition, PlayerState } from '../contract/types'
import {
  FARM_COLS,
  FARM_ROWS,
  getAdjacentTilesForEdge,
  getFarmyardEdgeIds,
  getFarmyardTileKeySet,
  parseEdgeId,
  positionKey,
} from './farmyard-geometry'

export type CanalFarm = Pick<PlayerState, 'canals' | 'roomTiles' | 'farmyardExtensions'>

export type CanalSelectionError =
  | 'NO_SELECTION'
  | 'TOO_MANY_CANALS'
  | 'INVALID_EDGE'
  | 'CANAL_THROUGH_HOUSE'
  | 'CANAL_NOT_CONNECTED'
  | 'MILL_WITHOUT_WATER'

export type CanalSelectionResult = { ok: true } | { ok: false; code: CanalSelectionError }

export const riverEdgeIds: readonly string[] =
  Array.from({ length: FARM_ROWS }, (_, row) => `V-${row}-${FARM_COLS}`)

const riverEdges: ReadonlySet<string> = new Set(riverEdgeIds)

const tileEdgeIds = ({ row, col }: FarmTilePosition): string[] =>
  [`H-${row}-${col}`, `H-${row + 1}-${col}`, `V-${row}-${col}`, `V-${row}-${col + 1}`]

const edgeEnds = (edgeId: string): string[] => {
  const edge = parseEdgeId(edgeId)
  if (!edge) return []
  return [
    `${edge.row}:${edge.col}`,
    edge.type === 'H' ? `${edge.row}:${edge.col + 1}` : `${edge.row + 1}:${edge.col}`,
  ]
}

const edgeBetween = (a: FarmTilePosition, b: FarmTilePosition): string | null => {
  if (a.col === b.col && Math.abs(a.row - b.row) === 1) return `H-${Math.max(a.row, b.row)}-${a.col}`
  if (a.row === b.row && Math.abs(a.col - b.col) === 1) return `V-${a.row}-${Math.max(a.col, b.col)}`
  return null
}

export const hasCanalBetween = (
  farm: Pick<PlayerState, 'canals'>,
  a: FarmTilePosition,
  b: FarmTilePosition,
): boolean => {
  const edge = edgeBetween(a, b)
  return edge !== null && (farm.canals?.includes(edge) ?? false)
}

export const countTileWater = (farm: Pick<PlayerState, 'canals'>, tile: FarmTilePosition): number =>
  farm.canals === undefined
    ? 0
    : tileEdgeIds(tile).filter(edge => riverEdges.has(edge) || farm.canals!.includes(edge)).length

export const countPastureWater = (
  farm: Pick<PlayerState, 'canals'>,
  tiles: readonly FarmTilePosition[],
): number => {
  if (farm.canals === undefined) return 0
  const canals = new Set(farm.canals)
  return [...new Set(tiles.flatMap(tileEdgeIds))].filter(edge => riverEdges.has(edge) || canals.has(edge)).length
}

type FieldFarm = Pick<PlayerState, 'canals' | 'fields' | 'pastures'>

const getFieldTiles = ({ fields, pastures }: FieldFarm, tile: FarmTilePosition): readonly FarmTilePosition[] => {
  const includesTile = (tiles: readonly FarmTilePosition[] = []) =>
    tiles.some(entry => positionKey(entry) === positionKey(tile))
  return includesTile(fields) ? [tile] : pastures.find(({ tiles }) => includesTile(tiles))?.tiles ?? [tile]
}

export const countFieldWater = (farm: FieldFarm, tile: FarmTilePosition): number =>
  countPastureWater(farm, getFieldTiles(farm, tile))

export const hasWaterForSowing = (
  farm: FieldFarm & Pick<PlayerState, 'farmyardExtensions'>,
  tile: FarmTilePosition,
): boolean =>
  farm.canals === undefined || !getFarmyardTileKeySet(farm).has(positionKey(tile)) || countFieldWater(farm, tile) > 0

export const countCanalsLeftInSupply = (players: readonly Pick<PlayerState, 'canals'>[]): number =>
  Math.max(0, CANAL_SUPPLY - players.reduce((built, player) => built + (player.canals?.length ?? 0), 0))

const runsThroughHouse = (farm: CanalFarm, edgeId: string): boolean => {
  const rooms = new Set(farm.roomTiles.map(positionKey))
  return getAdjacentTilesForEdge(edgeId).every(tile => rooms.has(positionKey(tile)))
}

const getOpenCanalEdges = (farm: CanalFarm): string[] => {
  const built = new Set(farm.canals ?? [])
  return getFarmyardEdgeIds(farm).filter(edge =>
    !riverEdges.has(edge) && !built.has(edge) && !runsThroughHouse(farm, edge))
}

const growNetwork = (farm: CanalFarm, candidates: readonly string[], steps: number): Set<string> => {
  const wet = new Set([...riverEdgeIds, ...(farm.canals ?? [])].flatMap(edgeEnds))
  const reached = new Set<string>()
  for (let step = 0; step < steps; step += 1) {
    const next = candidates.filter(edge => !reached.has(edge) && edgeEnds(edge).some(end => wet.has(end)))
    if (next.length === 0) break
    for (const edge of next) {
      reached.add(edge)
      edgeEnds(edge).forEach(end => wet.add(end))
    }
  }
  return reached
}

export const getCanalEdgesInReach = (farm: CanalFarm, maxSelections: number): string[] =>
  farm.canals === undefined ? [] : [...growNetwork(farm, getOpenCanalEdges(farm), maxSelections)]

export const getNextCanalEdges = (farm: CanalFarm, selected: readonly string[]): string[] =>
  getCanalEdgesInReach({ ...farm, canals: [...(farm.canals ?? []), ...selected] }, 1)

export const keepConnectedCanals = (farm: CanalFarm, edges: readonly string[]): string[] => {
  const connected = growNetwork(farm, edges, edges.length)
  return edges.filter(edge => connected.has(edge))
}

export const validateCanalSelection = (
  farm: CanalFarm,
  edges: readonly string[],
  maxSelections: number,
): CanalSelectionResult => {
  if (edges.length === 0) return { ok: false, code: 'NO_SELECTION' }
  if (edges.length > maxSelections) return { ok: false, code: 'TOO_MANY_CANALS' }
  const open = new Set(getOpenCanalEdges(farm))
  const tiles = getFarmyardTileKeySet(farm)
  if (farm.canals === undefined || new Set(edges).size !== edges.length) return { ok: false, code: 'INVALID_EDGE' }
  for (const edge of edges) {
    if (open.has(edge)) continue
    const onFarm = getAdjacentTilesForEdge(edge).some(tile => tiles.has(positionKey(tile)))
    return { ok: false, code: onFarm && runsThroughHouse(farm, edge) ? 'CANAL_THROUGH_HOUSE' : 'INVALID_EDGE' }
  }
  return keepConnectedCanals(farm, edges).length === edges.length
    ? { ok: true }
    : { ok: false, code: 'CANAL_NOT_CONNECTED' }
}

export type CanalNetworkFarm = CanalFarm & Pick<PlayerState, 'mills'>

export const validateCanalNetwork = (farm: CanalNetworkFarm, canals: readonly string[]): CanalSelectionResult => {
  const bare = { ...farm, canals: [] }
  if (canals.length > 0) {
    const laid = validateCanalSelection(bare, canals, canals.length)
    if (!laid.ok) return laid
  }
  return (farm.mills ?? []).every(mill => countTileWater({ canals: [...canals] }, mill) > 0)
    ? { ok: true }
    : { ok: false, code: 'MILL_WITHOUT_WATER' }
}

const withoutEdges = (canals: readonly string[], edges: readonly string[]): string[] => {
  const removed = new Set(edges)
  return canals.filter(edge => !removed.has(edge))
}

export const canTakeCanalAway = (farm: CanalNetworkFarm): boolean => {
  const canals = farm.canals ?? []
  return canals.some(edge => validateCanalNetwork(farm, withoutEdges(canals, [edge])).ok)
}

export const rerouteCanals = (canals: readonly string[], removed: readonly string[], placed: readonly string[]): string[] =>
  [...withoutEdges(canals, removed), ...placed]

export const getCanalEdgesAfterRemoval = (farm: CanalFarm, removed: readonly string[]): string[] =>
  getOpenCanalEdges({ ...farm, canals: withoutEdges(farm.canals ?? [], removed) })
