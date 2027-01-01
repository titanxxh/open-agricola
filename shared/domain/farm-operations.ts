import { planFarmyardExtension } from './farmyard-extensions'
import type { FarmTerrainKind } from '../moor/types'
import type { FarmOperationResult, FarmTilePosition, FarmyardExtension, FarmyardSpaceState, FruitTree, Mill, PlayerState, Resource, StableConstruction } from '../contract/types'
import type { EventSink, FarmTerrainChangedEvent } from '../contract/events'
import { getAdjacentTilesForEdge, parsePositionKey, getFarmyardTilePositions, positionKey } from './farmyard-geometry'
import { normalizeFarmyardSpaceStates, getFarmyardSpaceStates } from './farmyard-space-states'
import { getPasturesClosedByBorders } from './farmyard-regions'
import { getNewlyUsedFarmyardTiles, getUsedFarmyardTileKeys } from './farmyard-usage'
import { assignStablePieceIds, getOrdinaryStableCount } from './stable-pieces'

export type FarmOperation = (
  | { kind: 'space-states'; states: FarmyardSpaceState[]; positions: readonly FarmTilePosition[] }
  | { kind: 'extension'; extension: FarmyardExtension; terrain: PlayerState['farmTerrain']; positions: readonly FarmTilePosition[] }
  | { kind: 'remove-stables'; positions: readonly FarmTilePosition[] }
  | { kind: 'remove-fences'; indexes: readonly number[]; positions: readonly FarmTilePosition[] }
  | { kind: 'remove-fields'; positions: readonly FarmTilePosition[] }
  | { kind: 'remove-rooms'; positions: readonly FarmTilePosition[] }
  | { kind: 'crops'; preparedPlayer: PlayerState; positions: readonly FarmTilePosition[] }
  | { kind: 'rooms'; positions: readonly FarmTilePosition[] }
  | { kind: 'stables'; positions: readonly FarmTilePosition[]; preparedPlayer?: PlayerState;
      standingSpecialStableCount: number; specialStables?: Array<FarmTilePosition & { sourceCardId: string }> }
  | { kind: 'plow'; position: FarmTilePosition; preparedPlayer: PlayerState }
  | { kind: 'canals'; edges: readonly string[] }
  | { kind: 'reroute-canals'; canals: readonly string[]; edges: readonly string[] }
  | { kind: 'fruit-trees'; trees: readonly FruitTree[]; positions: readonly FarmTilePosition[] }
  | { kind: 'mill'; mill: Mill; positions: readonly FarmTilePosition[] }
  | { kind: 'fence'; positions: readonly FarmTilePosition[]; preparedPlayer: PlayerState }
  | { kind: 'pastures'; positions: readonly FarmTilePosition[]; pastures: PlayerState['pastures'];
      replacesTerrain?: readonly Pick<FarmTerrainChangedEvent, 'playerId' | 'changes'>[] }
  | { kind: 'terrain'; positions: readonly FarmTilePosition[]; preparedPlayer: PlayerState;
      mode: Extract<FarmOperationResult, { kind: 'terrain' }>['terrainMode']; changes: Extract<FarmOperationResult, { kind: 'terrain' }>['terrainChanges'] }
) & { sourceCardId?: string }

const copyLayout = (player: PlayerState): FarmOperationResult['before'] => ({
  roomTiles: player.roomTiles.map(({ row, col }) => ({ row, col })),
  stableTiles: player.stableTiles.map(({ row, col }) => ({ row, col })),
  fields: player.fields.map(field => ({ ...field, stacks: field.stacks.map(stack => ({ ...stack })) })),
  fenceSegments: player.fenceSegments.map(segment => ({ ...segment, source: segment.source ? { ...segment.source } : undefined })),
  pastures: player.pastures.map(pasture => ({ ...pasture, tiles: pasture.tiles?.map(({ row, col }) => ({ row, col })) })),
  farmyardSpaceStates: (player.farmyardSpaceStates ?? []).map(state => ({ ...state, ...(state.resources ? { resources: { ...state.resources } } : {}), ...(state.crop ? { crop: { ...state.crop } } : {}) })),
  ...(player.canals ? { canals: [...player.canals] } : {}),
  ...(player.fruitTrees ? { fruitTrees: player.fruitTrees.map(tree => ({ ...tree })) } : {}),
  ...(player.mills ? { mills: player.mills.map(mill => ({ ...mill })) } : {}),
  ...(player.farmTerrain ? { farmTerrain: player.farmTerrain.map(tile => ({ ...tile })) } : {}),
  ...(player.farmyardExtensions ? { farmyardExtensions: player.farmyardExtensions.map(extension => ({ ...extension, tiles: extension.tiles.map(({ row, col }) => ({ row, col })) })) } : {}),
})

const commitPreparedPlayer = (player: PlayerState, prepared: PlayerState): void => {
  for (const key of Object.keys(player) as Array<keyof PlayerState>) {
    if (!(key in prepared)) delete player[key]
  }
  Object.assign(player, prepared)
}

const operationPositions = (operation: FarmOperation, farmTiles: ReadonlySet<string>): readonly FarmTilePosition[] => {
  if (operation.kind === 'plow') return [operation.position]
  if (operation.kind !== 'canals' && operation.kind !== 'reroute-canals') return operation.positions
  const tiles = new Map(operation.edges.flatMap(getAdjacentTilesForEdge).map(tile => [positionKey(tile), tile]))
  return [...tiles].flatMap(([key, tile]) => farmTiles.has(key) ? [tile] : [])
}

export function commitFarmOperation(player: PlayerState, operation: FarmOperation, eventSink?: EventSink): FarmOperationResult {
  if (operation.kind === 'stables' || operation.kind === 'remove-stables') assignStablePieceIds(player)
  const before = copyLayout(player)
  const stablePieces = { ...player.stablePieceIds }
  const existingPositions = new Set(getFarmyardTilePositions(player).map(positionKey))
  const previouslyUsed = getUsedFarmyardTileKeys(player)
  if (operation.kind === 'pastures') {
    for (const replacement of operation.replacesTerrain ?? []) {
      if (replacement.playerId !== player.id) continue
      for (const change of replacement.changes) {
        if (change.before && !change.after && !change.fieldCreated) previouslyUsed.add(positionKey(change))
      }
    }
  }
  switch (operation.kind) {
    case 'space-states':
      player.farmyardSpaceStates = operation.states
      break
    case 'extension':
      player.farmyardExtensions = [...(player.farmyardExtensions ?? []), operation.extension]
      if (operation.terrain) player.farmTerrain = operation.terrain
      break
    case 'remove-stables': {
      const removed = new Set(operation.positions.map(positionKey))
      player.stableTiles = player.stableTiles.filter(tile => !removed.has(positionKey(tile)))
      assignStablePieceIds(player)
      break
    }
    case 'remove-fences':
      player.fenceSegments = player.fenceSegments.filter((_, index) => !operation.indexes.includes(index))
      break
    case 'remove-fields': {
      const removed = new Set(operation.positions.map(positionKey))
      player.fields = player.fields.filter(field => !removed.has(positionKey(field)))
      break
    }
    case 'remove-rooms': {
      const removed = new Set(operation.positions.map(positionKey))
      const remaining = player.roomTiles.filter(tile => !removed.has(positionKey(tile)))
      player.rooms -= player.roomTiles.length - remaining.length
      player.roomTiles = remaining
      break
    }
    case 'rooms':
      player.roomTiles = [...player.roomTiles, ...operation.positions.map(({ row, col }) => ({ row, col }))]
      player.rooms += operation.positions.length
      break
    case 'stables':
      if (operation.preparedPlayer) commitPreparedPlayer(player, operation.preparedPlayer)
      player.stablePieceIds = stablePieces
      player.stableTiles = [...player.stableTiles, ...operation.positions.map(({ row, col }) => ({ row, col }))]
      assignStablePieceIds(player)
      break
    case 'plow':
    case 'fence':
    case 'terrain':
    case 'crops':
      commitPreparedPlayer(player, operation.preparedPlayer)
      break
    case 'pastures':
      player.pastures = operation.pastures
      break
    case 'canals':
      player.canals = [...(player.canals ?? []), ...operation.edges]
      break
    case 'reroute-canals':
      player.canals = [...operation.canals]
      break
    case 'fruit-trees':
      player.fruitTrees = operation.trees.map(({ row, col, wood }) => ({ row, col, wood }))
      break
    case 'mill':
      player.mills = [...(player.mills ?? []), { ...operation.mill }]
      break
    default: {
      const exhaustive: never = operation
      return exhaustive
    }
  }
  const closedByBorders = getPasturesClosedByBorders(player)
  if (closedByBorders.length > 0) player.pastures = [...player.pastures, ...closedByBorders]
  const result = {
    playerId: player.id,
    ...(operation.sourceCardId ? { sourceCardId: operation.sourceCardId } : {}),
    positions: operationPositions(operation, existingPositions).map(({ row, col }) => ({ row, col })),
    newlyUsedTiles: getNewlyUsedFarmyardTiles(player, previouslyUsed).filter(tile => existingPositions.has(positionKey(tile))),
    before,
    after: copyLayout(player),
  }
  if (result.newlyUsedTiles.length > 0) eventSink?.emit<'farm.spacesUsed'>({
    type: 'farm.spacesUsed', newlyUsedTiles: result.newlyUsedTiles,
    ...(operation.sourceCardId ? { sourceCardId: operation.sourceCardId } : {}),
  })
  if (operation.kind === 'remove-fields' || operation.kind === 'remove-rooms') {
    const kind = operation.kind === 'remove-fields' ? 'field' as const : 'room' as const
    const remaining = new Set((kind === 'field' ? player.fields : player.roomTiles).map(positionKey))
    const previous = kind === 'field' ? before.fields : before.roomTiles
    const removedTiles = previous
      .filter(tile => operation.positions.some(position => positionKey(position) === positionKey(tile)) && !remaining.has(positionKey(tile)))
      .map(({ row, col }) => ({ playerId: player.id, row, col, kind }))
    if (removedTiles.length > 0) eventSink?.emit<'farm.tilesRemoved'>({
      type: 'farm.tilesRemoved', removedTiles,
      ...(operation.sourceCardId ? { sourceCardId: operation.sourceCardId } : {}),
    })
  }
  if (operation.kind === 'rooms') {
    if (operation.positions.length > 0 && player.turnConstruction) player.turnConstruction.roomType = player.houseType
    return { ...result, kind: 'rooms', roomType: player.houseType }
  }
  if (operation.kind === 'stables') {
    const pieces = player.stablePieceIds ?? {}
    const firstOrdinal = getOrdinaryStableCount(before) + operation.standingSpecialStableCount + 1
    const stables: StableConstruction[] = operation.positions.map((tile, index) => ({
      ...tile, kind: 'normal', pieceId: pieces[positionKey(tile)]!, ordinal: firstOrdinal + index,
    }))
    for (const special of operation.specialStables ?? []) {
      stables.push({ ...special, kind: 'special', ordinal: firstOrdinal + stables.length })
    }
    if (player.turnConstruction) {
      const built = new Set(player.turnConstruction.stablePieces)
      for (const stable of stables) built.add(stable.kind === 'normal' ? `normal:${stable.pieceId}` : `special:${stable.sourceCardId}`)
      player.turnConstruction.stablePieces = [...built]
    }
    return { ...result, kind: 'stables', stables }
  }
  if (operation.kind === 'canals') return { ...result, kind: 'canals', edges: [...operation.edges] }
  if (operation.kind === 'fence' && player.turnConstruction) {
    const previous = new Set(before.fenceSegments.filter(segment => segment.type === 'fence').map(segment => segment.edge))
    if (player.fenceSegments.some(segment => segment.type === 'fence' && !previous.has(segment.edge))) player.turnConstruction.fenceBuilt = true
  }
  return operation.kind === 'terrain'
    ? { ...result, kind: 'terrain', terrainMode: operation.mode, terrainChanges: operation.changes }
    : { ...result, kind: operation.kind }
}

export const addFarmyardSpaceState = (
  player: PlayerState,
  state: FarmyardSpaceState,
  eventSink?: EventSink,
) => {
  const previous = getFarmyardSpaceStates(player).find((entry) =>
    entry.spaceKey === state.spaceKey && entry.kind === state.kind && entry.sourceCardId === state.sourceCardId,
  )
  const next = normalizeFarmyardSpaceStates([
    ...getFarmyardSpaceStates(player).filter((entry) =>
      !(entry.spaceKey === state.spaceKey && entry.kind === state.kind && entry.sourceCardId === state.sourceCardId),
    ),
    state,
  ])
  const tile = parsePositionKey(state.spaceKey)
  const operation = commitFarmOperation(player, { kind: 'space-states', states: next, positions: tile ? [tile] : [], sourceCardId: state.sourceCardId }, eventSink)
  const resources: Partial<Resource> = {}
  for (const resource of Object.keys(state.resources ?? {}) as Array<keyof Resource>) {
    const added = (state.resources?.[resource] ?? 0) - (previous?.resources?.[resource] ?? 0)
    if (added > 0) resources[resource] = added
  }
  if (tile && Object.keys(resources).length > 0) {
    eventSink?.emit<'resource.moved'>({
      type: 'resource.moved', sourceCardId: state.sourceCardId,
      resources, from: { kind: 'supply' },
      to: { kind: 'field', playerId: player.id, ...tile }, reason: 'cardEffect',
    })
  }
  return operation
}


export function addFarmyardExtension(player: PlayerState, sourceCardId: string, tiles: FarmTilePosition[], eventSink?: EventSink, initialTerrain?: FarmTerrainKind): boolean {
  const extension = planFarmyardExtension(player, sourceCardId, tiles)
  if (!extension) return false
  commitFarmOperation(player, { kind: 'extension', extension, positions: extension.tiles, sourceCardId,
    terrain: initialTerrain ? [...(player.farmTerrain ?? []), ...extension.tiles.map(tile => ({ ...tile, kind: initialTerrain }))] : player.farmTerrain,
  }, eventSink)
  return true
}
