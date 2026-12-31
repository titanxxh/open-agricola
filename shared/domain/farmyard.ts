import { FIELD_CROPS, type FieldCrop } from '../contract/field-crops'
import type {
  CropStack,
  FenceSegment,
  FenceSegmentType,
  GameState,
  PlayerState,
  Pasture,
  FarmTilePosition,
} from '../contract/types.ts'
import {
  createDefaultRoomTiles,
  getFarmyardEdgeIds,
  getFarmyardTilePositions,
  isFarmyardBorderEdge,
  isFarmyardEdge,
  isWithinFarmyard,
  parseEdgeId,
} from '../domain/farm.ts'
import { ANIMAL_KEYS } from './animal-holder-state.ts'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../contract/animals.ts'
import {
  getPastureAnimalCounts,
  getPastureCapacity,
  getPastureSize,
  getPastureViews,
  setPastureAnimalCounts,
  type Pasture as PastureView,
} from './pasture.ts'
import { isOwnOrdinaryFenceSegment } from './fence-segments.ts'
import { keepConnectedPositions } from './farmyard-geometry.ts'
import { computeFencedRegions, getPhysicalEnclosingEdges, needsPhysicalFence, regionKey } from './farmyard-regions.ts'
import { hasCanalBetween, hasWaterForSowing } from './canals.ts'
import { BASE_SOW_AMOUNT } from './sow-amount.ts'

export { computeFencedRegions } from './farmyard-regions.ts'
export const defaultFenceWoodCosts = { fence: 1, palisade: 2 } as const

export type FarmField = {
  stacks: CropStack[]
  row: number
  col: number
}

export type { Pasture } from '../contract/types.ts'

type FarmAnimalType = NonNullable<Pasture['animalType']>

type PlayerFarmAnimalState = PlayerFarmState & {
  houseAnimals?: Record<string, FarmAnimalType>
  stableAnimals?: PlayerState['stableAnimals']
}

export type PlayerFarmState = {
  id: string
  name: string
  resources: {
    wood: number
    clay: number
    reed: number
    stone: number
    food: number
    grain: number
    vegetable: number
    sheep: number
    boar: number
    cattle: number
    horse?: number
    fuel?: number
    fruit?: number
    cider?: number
    begging: number
  }
  rooms: number
  houseType: 'wood' | 'clay' | 'stone'
  fields: FarmField[]
  farmyardExtensions?: PlayerState['farmyardExtensions']
  farmyardSpaceStates?: PlayerState['farmyardSpaceStates']
  roomTiles: FarmTilePosition[]
  stableTiles: FarmTilePosition[]
  farmTerrain?: PlayerState['farmTerrain']
  canals?: PlayerState['canals']
  fruitTrees?: PlayerState['fruitTrees']
  mills?: PlayerState['mills']
  fenceSegments: FenceSegment[]
  pastures: Pasture[]
}

export type FenceValidationError = {
  code:
    | 'INVALID_EDGE'
    | 'NO_NEW_FENCES'
    | 'NOT_ENOUGH_WOOD'
    | 'MAX_FENCES_EXCEEDED'
    | 'FENCE_NOT_CONNECTED'
    | 'NO_ENCLOSED_AREA'
    | 'ENCLOSED_TILE_OCCUPIED'
    | 'LOCKED'
    | 'EDGE_TYPE_CONFLICT'
    | 'SEGMENT_TYPE_NOT_ALLOWED'
    | 'PALISADES_NOT_UNLOCKED'
    | 'PALISADE_NOT_ON_BORDER'
    | 'TOO_FEW_FENCES'
    | 'TOO_MANY_FENCES'
    | 'PASTURE_BOUNDS_NOT_MET'
    | 'ANIMAL_CAPACITY_INSUFFICIENT'
    | 'BORROWED_FENCE_SOURCE_REQUIRED'
    | 'BORROWED_FENCE_SOURCE_INVALID'
    | 'BORROWED_FENCE_DONOR_LIMIT_EXCEEDED'
  edges: string[]
  palisadeEdges: string[]
  newFenceEdges: string[]
  newPalisadeEdges: string[]
}

export type FenceValidationResult<T extends PlayerFarmState = PlayerFarmState> =
  | {
      ok: true
      player: T
      newFenceEdges: string[]
      newPalisadeEdges: string[]
      newPastures: Pasture[]
      payableWoodCost: number
    }
  | { ok: false; error: FenceValidationError }

export type BorrowedFenceSourcePolicy = {
  kind: 'borrowed'
  donorCaps: Record<string, number>
}
export type FenceSourcePolicy = 'ownOnly' | BorrowedFenceSourcePolicy
export type FenceCostPolicy = {
  fence?: { wood?: number }
  palisade?: { wood?: number }
  fixedWood?: number
}
export type Bounds = { min?: number; max?: number }
export type FenceSegmentBounds = {
  fence?: Bounds
  palisade?: Bounds
  total?: Bounds
}
export type FencePastureBounds = {
  count?: Bounds
  totalSize?: Bounds
}
export type FenceValidationOptions = {
  skipPayment?: boolean
  allowPalisades?: boolean
  allowedSegmentTypes?: FenceSegmentType[]
  sourcePolicy?: FenceSourcePolicy
  segmentBounds?: FenceSegmentBounds
  newPastureBounds?: FencePastureBounds
  newRegionBounds?: FencePastureBounds
  costPolicy?: FenceCostPolicy
  preserveAnimalTotals?: boolean
  connectionPolicy?: 'allowDisconnected'
  allowedNewRegionTiles?: FarmTilePosition[]
  allowTerrainInNewRegions?: boolean
  suppressTerrainRegions?: boolean
  ordinaryFenceBuildLimit?: number
  availableOrdinaryFenceTokens?: number
  fenceSources?: Record<string, string>
  nonPastureAnimalCounts?: Partial<Record<AnimalKey, number>>
  canHouseAllAnimals?: (player: PlayerFarmState) => boolean
  pastureBounds?: {
    newPastures?: Bounds
    changedPastures?: Bounds
    newPastureSize?: Bounds
  }
}

export type PlowValidationError = {
  code:
    | 'NO_SELECTION'
    | 'INVALID_POSITION'
    | 'OCCUPIED'
    | 'NOT_ADJACENT'
    | 'FENCED'
    | 'LOCKED'
}

export type PlowAdjacencyPolicy = 'default' | 'ignore' | 'notAdjacentToFields'

export type PlowValidationOptions = {
  adjacencyPolicy?: PlowAdjacencyPolicy
}

export type PlowValidationResult<T extends PlayerFarmState = PlayerFarmState> =
  | { ok: true; player: T }
  | { ok: false; error: PlowValidationError }

export type SowSelection = {
  row: number
  col: number
  crop: FieldCrop
}

export type SowValidationError = {
  code:
    | 'NO_SELECTION'
    | 'INVALID_POSITION'
    | 'NOT_EMPTY'
    | 'NO_WATER'
    | 'NOT_ENOUGH_SEEDS'
    | 'INVALID_CROP'
}

export type SowValidationResult<T extends PlayerFarmState = PlayerFarmState> =
  | { ok: true; player: T }
  | { ok: false; error: SowValidationError }

type SowValidationOptions = {
  maxSelections?: number
  maxSeedSelections?: number
  minSelections?: number
  allowedFieldKeys?: ReadonlySet<string>
  excludedFields?: FarmTilePosition[]
  extraAllowedCrops?: Map<string, SowSelection['crop'][]>
  extraGroupKeys?: Map<string, string>
  normalFieldAllowedCrops?: SowSelection['crop'][]
  sowAmounts?: ReadonlyMap<string, number>
}

const DEFAULT_NORMAL_FIELD_CROPS = ['grain', 'vegetable'] as const satisfies readonly SowSelection['crop'][]
const ALL_CROPS = FIELD_CROPS

export const isBorrowedFenceSourcePolicy = (
  policy: FenceSourcePolicy | undefined,
): policy is BorrowedFenceSourcePolicy =>
  typeof policy === 'object' &&
  policy !== null &&
  policy.kind === 'borrowed' &&
  typeof (policy as { donorCaps?: unknown }).donorCaps === 'object' &&
  (policy as { donorCaps?: unknown }).donorCaps !== null &&
  !Array.isArray((policy as { donorCaps?: unknown }).donorCaps)

export const borrowedFenceDonorCapTotal = (
  policy: BorrowedFenceSourcePolicy,
): number =>
  Object.values(policy.donorCaps).reduce(
    (sum, cap) => sum + (Number.isInteger(cap) && cap > 0 ? cap : 0),
    0,
  )

export type RoomSelectionResult =
  | { ok: true; selectedKeys: Set<string> }
  | { ok: false; code: string }

export type StableSelectionResult =
  | { ok: true; selectedKeys: Set<string> }
  | { ok: false; code: string }

const MAX_FENCES = 15
const MAX_STABLE_COUNT = 4

const localPositionKey = (pos: FarmTilePosition) => `${pos.row}-${pos.col}`

export const getAllEdgeIds = (player?: Pick<PlayerFarmState, 'farmyardExtensions'>) =>
  getFarmyardEdgeIds(player)

export function normalizePlayerFarm<T extends PlayerFarmState>(player: T): T {
  const desiredRooms = player.rooms ?? 2
  const roomTiles =
    player.roomTiles && player.roomTiles.length > 0
      ? [...player.roomTiles]
      : createDefaultRoomTiles(desiredRooms)
  const farmyardExtensions = player.farmyardExtensions ?? []
  const allPositions = getFarmyardTilePositions({ farmyardExtensions })
  const farmyardTileKeys = new Set(allPositions.map(localPositionKey))
  if (roomTiles.length < desiredRooms) {
    const used = new Set(roomTiles.map(localPositionKey))
    allPositions.forEach((pos) => {
      if (roomTiles.length >= desiredRooms) return
      const key = localPositionKey(pos)
      if (used.has(key)) return
      roomTiles.push(pos)
      used.add(key)
    })
  }
  if (roomTiles.length > desiredRooms) {
    roomTiles.length = desiredRooms
  }
  const used = new Set(roomTiles.map(localPositionKey))
  const farmTerrain = (player.farmTerrain ?? []).map((tile) => ({ ...tile }))
  farmTerrain.forEach((tile) => used.add(localPositionKey(tile)))
  const nextEmpty = () =>
    allPositions.find((pos) => !used.has(localPositionKey(pos)))
  const normalizedFields = (player.fields ?? []).flatMap((field) => {
    const row = Number.isFinite(field.row) ? field.row : -1
    const col = Number.isFinite(field.col) ? field.col : -1
    const key = `${row}-${col}`
    if (farmyardTileKeys.has(key) && !used.has(key)) {
      used.add(key)
      return [{ ...field, row, col }]
    }
    const next = nextEmpty()
    if (!next) return []
    used.add(localPositionKey(next))
    return [{ ...field, row: next.row, col: next.col }]
  })
  const usedTiles = new Set(roomTiles.map(localPositionKey))
  farmTerrain.forEach((tile) => usedTiles.add(localPositionKey(tile)))
  normalizedFields.forEach((field) =>
    usedTiles.add(localPositionKey({ row: field.row, col: field.col })),
  )
  const stableTiles = (player.stableTiles ?? []).filter((tile) => {
    const key = localPositionKey(tile)
    if (!farmyardTileKeys.has(key)) return false
    if (usedTiles.has(key)) return false
    usedTiles.add(key)
    return true
  })
  return {
    ...player,
    roomTiles,
    fields: normalizedFields,
    fenceSegments: player.fenceSegments ?? [],
    pastures: player.pastures ?? [],
    stableTiles,
    farmTerrain,
  }
}

const animalTypesForPlayer = (player: PlayerFarmAnimalState): readonly AnimalKey[] =>
  (player.resources?.horse ?? 0) > 0 ||
  Object.values(player.houseAnimals ?? {}).includes('horse') ||
  Object.values(player.stableAnimals ?? {}).some(assignment => assignment.animalType === 'horse' && assignment.animalCount > 0) ||
  (player.pastures ?? []).some((pasture) => (getPastureAnimalCounts(pasture).horse ?? 0) > 0)
    ? ALL_ANIMAL_KEYS
    : ANIMAL_KEYS

const countNonPastureAnimals = (player: PlayerFarmAnimalState) => {
  const totals: Partial<Record<FarmAnimalType, number>> = { sheep: 0, boar: 0, cattle: 0 }
  const roomKeys = new Set(player.roomTiles.map(localPositionKey))
  Object.entries(player.houseAnimals ?? {}).filter(([key]) => roomKeys.has(key)).forEach(([, animal]) => {
    totals[animal] = (totals[animal] ?? 0) + 1
  })
  Object.values(player.stableAnimals ?? {}).forEach(({ animalType, animalCount }) => {
    totals[animalType] = (totals[animalType] ?? 0) + animalCount
  })
  return totals
}

const settlePastureAnimals = (
  player: PlayerFarmState,
  sourcePlayer: PlayerFarmState = player,
  assignedNonPastureAnimals?: Partial<Record<AnimalKey, number>>,
): Partial<Record<AnimalKey, number>> => {
  const sourceAnimalPlayer = sourcePlayer as PlayerFarmAnimalState
  const nonPastureTotals = assignedNonPastureAnimals ?? countNonPastureAnimals(sourceAnimalPlayer)
  const animalTypes = animalTypesForPlayer(sourceAnimalPlayer)
  const totals: Partial<Record<FarmAnimalType, number>> = {}
  for (const animalType of animalTypes) {
    totals[animalType] = Math.max(
      0,
      ((player.resources?.[animalType] ?? 0) as number) - (nonPastureTotals[animalType] ?? 0),
    )
  }
  const previousByRegion = new Map((sourcePlayer.pastures ?? []).map((pasture) => [regionKey(pasture.tiles), pasture]))
  const settle = (keepPrevious: boolean) => {
    const remaining = { ...totals }
    const layout = (player.pastures ?? []).map((pasture) => {
      const previous = keepPrevious ? previousByRegion.get(regionKey(pasture.tiles)) : undefined
      const stored: Partial<Record<AnimalKey, number>> = previous ? getPastureAnimalCounts(previous) : {}
      const counts: Partial<Record<AnimalKey, number>> = {}
      for (const animalType of animalTypes) {
        const count = Math.min(stored[animalType] ?? 0, remaining[animalType] ?? 0)
        if (count <= 0) continue
        counts[animalType] = count
        remaining[animalType] = (remaining[animalType] ?? 0) - count
      }
      return counts
    })
    const spare = (index: number) => Math.max(0, getPastureCapacity(player, player.pastures[index]!)
      - animalTypes.reduce((sum, animalType) => sum + (layout[index]![animalType] ?? 0), 0))
    const place = (index: number, animalType: FarmAnimalType) => {
      const count = Math.min(remaining[animalType] ?? 0, spare(index))
      if (count <= 0) return
      layout[index]![animalType] = (layout[index]![animalType] ?? 0) + count
      remaining[animalType] = (remaining[animalType] ?? 0) - count
    }
    layout.forEach((counts, index) => {
      if (animalTypes.some((animalType) => (counts[animalType] ?? 0) > 0)) return
      const animalType = animalTypes.find((candidate) => (remaining[candidate] ?? 0) > 0)
      if (animalType) place(index, animalType)
    })
    layout.forEach((counts, index) => {
      for (const animalType of animalTypes) if ((counts[animalType] ?? 0) > 0) place(index, animalType)
    })
    const placed = layout.reduce((sum, counts) =>
      sum + animalTypes.reduce((count, animalType) => count + (counts[animalType] ?? 0), 0), 0)
    return { layout, placed }
  }
  const kept = settle(true)
  const refilled = settle(false)
  const chosen = refilled.placed > kept.placed ? refilled : kept
  ;(player.pastures ?? []).forEach((pasture, index) => setPastureAnimalCounts(pasture, chosen.layout[index]!))
  const unplaced: Partial<Record<AnimalKey, number>> = {}
  for (const animalType of animalTypes) {
    const placed = chosen.layout.reduce((sum, counts) => sum + (counts[animalType] ?? 0), 0)
    const left = (totals[animalType] ?? 0) - placed
    if (left > 0) unplaced[animalType] = left
  }
  return unplaced
}

const getFencedTileKeys = (player: PlayerFarmState) => {
  const edgeSet = new Set((player.fenceSegments ?? []).map((s) => s.edge))
  const regions = computeFencedRegions(edgeSet, player).filter((region) => region.fenced)
  const fencedKeys = new Set<string>()
  regions.forEach((region) => {
    region.tiles.forEach((tile) => fencedKeys.add(localPositionKey(tile)))
  })
  return fencedKeys
}

export const validatePlowSelection = <T extends PlayerFarmState>(
  player: T,
  tile?: FarmTilePosition,
  lockedKeys?: Set<string>,
  options: PlowValidationOptions = {},
): PlowValidationResult<T> => {
  if (!tile) {
    return { ok: false, error: { code: 'NO_SELECTION' } }
  }
  const normalized = normalizePlayerFarm(player)
  if (!isWithinFarmyard(normalized, tile)) {
    return { ok: false, error: { code: 'INVALID_POSITION' } }
  }
  const occupied = new Set(normalized.roomTiles.map(localPositionKey))
  normalized.farmTerrain?.forEach((tile) => occupied.add(localPositionKey(tile)))
  normalized.fields.forEach((field) =>
    occupied.add(localPositionKey({ row: field.row, col: field.col })),
  )
  normalized.stableTiles.forEach((stable) => occupied.add(localPositionKey(stable)))
  const targetKey = localPositionKey(tile)
  if (occupied.has(targetKey)) {
    return { ok: false, error: { code: 'OCCUPIED' } }
  }
  const fencedKeys = getFencedTileKeys(normalized)
  if (fencedKeys.has(targetKey)) {
    return { ok: false, error: { code: 'FENCED' } }
  }
  if (lockedKeys?.has(targetKey)) {
    return { ok: false, error: { code: 'LOCKED' } }
  }
  if (normalized.fields.length > 0) {
    const fieldKeys = new Set(
      normalized.fields.map((field) =>
        localPositionKey({ row: field.row, col: field.col }),
      ),
    )
    const deltas = [
      { dr: -1, dc: 0 },
      { dr: 1, dc: 0 },
      { dr: 0, dc: -1 },
      { dr: 0, dc: 1 },
    ]
    const adjacent = deltas.some((delta) =>
      fieldKeys.has(`${tile.row + delta.dr}-${tile.col + delta.dc}`),
    )
    if (options.adjacencyPolicy === 'notAdjacentToFields' && adjacent) {
      return { ok: false, error: { code: 'NOT_ADJACENT' } }
    }
    if ((options.adjacencyPolicy ?? 'default') === 'default' && !adjacent) {
      return { ok: false, error: { code: 'NOT_ADJACENT' } }
    }
  }
  const updated = {
    ...normalized,
    fields: [
      ...normalized.fields,
      { stacks: [], row: tile.row, col: tile.col },
    ],
  }
  return { ok: true, player: updated as T }
}

const buildFieldMap = (fields: FarmField[]) => {
  const map = new Map<string, FarmField>()
  fields.forEach((field) => {
    map.set(localPositionKey({ row: field.row, col: field.col }), field)
  })
  return map
}

export const validateSowSelection = <T extends PlayerFarmState>(
  player: T,
  selections: SowSelection[],
  options: SowValidationOptions = {},
): SowValidationResult<T> => {
  if (!Array.isArray(selections) || selections.length === 0) {
    return { ok: false, error: { code: 'NO_SELECTION' } }
  }
  const normalized = normalizePlayerFarm(player)
  const fieldMap = buildFieldMap(normalized.fields)
  const normalAllowed: readonly SowSelection['crop'][] =
    options.normalFieldAllowedCrops ?? DEFAULT_NORMAL_FIELD_CROPS
  const used = new Set<string>()
  const usedGroups = new Set<string>()
  const allowed = options.allowedFieldKeys
  const excluded = new Set(
    (options.excludedFields ?? []).map((field) => localPositionKey(field)),
  )
  const noCrops = () => Object.fromEntries(ALL_CROPS.map((crop) => [crop, 0])) as Record<SowSelection['crop'], number>
  const cropCount = noCrops()
  const farmyardCropCount = noCrops()
  for (const selection of selections) {
    const row = Number(selection?.row)
    const col = Number(selection?.col)
    if (!Number.isFinite(row) || !Number.isFinite(col)) {
      return { ok: false, error: { code: 'INVALID_POSITION' } }
    }
    const crop = selection?.crop as SowSelection['crop']
    if (!ALL_CROPS.includes(crop)) {
      return { ok: false, error: { code: 'INVALID_CROP' } }
    }
    const pos = { row, col }
    const key = localPositionKey(pos)
    const extraAllowedCrops = options.extraAllowedCrops?.get(key)
    const isExtraField = extraAllowedCrops !== undefined
    const allowedHere: readonly SowSelection['crop'][] = isExtraField
      ? extraAllowedCrops
      : normalAllowed
    if (!allowedHere.includes(crop)) {
      return { ok: false, error: { code: 'INVALID_CROP' } }
    }
    if (!isExtraField && !isWithinFarmyard(normalized, pos)) {
      return { ok: false, error: { code: 'INVALID_POSITION' } }
    }
    if (used.has(key)) continue
    if (excluded.has(key) || (allowed !== undefined && !allowed.has(key))) {
      return { ok: false, error: { code: 'INVALID_POSITION' } }
    }
    const field = fieldMap.get(key)
    if (!isExtraField && (!field || field.stacks.length !== 0)) {
      return { ok: false, error: { code: 'NOT_EMPTY' } }
    }
    if (!isExtraField && !hasWaterForSowing(normalized, pos)) {
      return { ok: false, error: { code: 'NO_WATER' } }
    }
    used.add(key)
    const groupKey = isExtraField
      ? (options.extraGroupKeys?.get(key) ?? key)
      : key
    usedGroups.add(groupKey)
    cropCount[crop] += 1
    if (isExtraField) continue
    farmyardCropCount[crop] += 1
  }
  if (
    typeof options.maxSelections === 'number' &&
    usedGroups.size > Math.max(0, Math.floor(options.maxSelections))
  ) {
    return { ok: false, error: { code: 'INVALID_POSITION' } }
  }
  if (typeof options.maxSeedSelections === 'number' && used.size > Math.max(0, Math.floor(options.maxSeedSelections))) {
    return { ok: false, error: { code: 'INVALID_POSITION' } }
  }
  const minSelections = typeof options.minSelections === 'number'
    ? Math.max(0, Math.floor(options.minSelections))
    : 1
  if (usedGroups.size < minSelections) {
    return { ok: false, error: { code: 'NO_SELECTION' } }
  }
  for (const crop of ALL_CROPS) {
    if (cropCount[crop] > (normalized.resources?.[crop] ?? 0)) {
      return { ok: false, error: { code: 'NOT_ENOUGH_SEEDS' } }
    }
  }
  const updatedFields: FarmField[] = normalized.fields.map((field) => {
    const selection = selections.find(
      (item) => item.row === field.row && item.col === field.col,
    )
    if (!selection) return field
    const key = localPositionKey({ row: field.row, col: field.col })
    if (options.extraAllowedCrops?.has(key)) return field
    return {
      ...field,
      stacks: [...field.stacks, {
        kind: selection.crop,
        remaining: options.sowAmounts?.get(key) ?? BASE_SOW_AMOUNT[selection.crop],
      }],
    }
  })
  const updated = {
    ...normalized,
    fields: updatedFields,
    resources: {
      ...normalized.resources,
      ...Object.fromEntries(ALL_CROPS.filter((crop) => farmyardCropCount[crop] > 0)
        .map((crop) => [crop, (normalized.resources?.[crop] ?? 0) - farmyardCropCount[crop]])),
    },
  }
  return { ok: true, player: updated as T }
}

export const validateRoomSelection = (
  player: PlayerFarmState,
  rooms: { row: number; col: number }[],
  lockedKeys?: Set<string>,
): RoomSelectionResult => {
  if (rooms.length === 0) {
    return { ok: false, code: 'NO_SELECTION' }
  }
  const normalized = normalizePlayerFarm(player)
  const roomSet = new Set(normalized.roomTiles.map(localPositionKey))
  const fieldSet = new Set(
    (normalized.fields ?? []).map((field) => localPositionKey(field)),
  )
  const stableSet = new Set(
    (normalized.stableTiles ?? []).map((tile) => localPositionKey(tile)),
  )
  const pastureSet = new Set(
    (normalized.pastures ?? [])
      .flatMap((pasture) => pasture.tiles ?? [])
      .map(localPositionKey),
  )
  const terrainSet = new Set((normalized.farmTerrain ?? []).map(localPositionKey))
  const selectedSet = new Set<string>()
  for (const room of rooms) {
    if (!isWithinFarmyard(normalized, room)) {
      return { ok: false, code: 'INVALID_POSITION' }
    }
    const key = localPositionKey(room)
    if (selectedSet.has(key)) return { ok: false, code: 'INVALID_POSITION' }
    if (
      roomSet.has(key) ||
      fieldSet.has(key) ||
      stableSet.has(key) ||
      pastureSet.has(key) ||
      terrainSet.has(key)
    ) {
      return { ok: false, code: 'OCCUPIED' }
    }
    if (lockedKeys?.has(key)) {
      return { ok: false, code: 'LOCKED' }
    }
    selectedSet.add(key)
  }
  if (selectedSet.size === 0) {
    return { ok: false, code: 'NO_SELECTION' }
  }
  const visited = new Set(roomSet)
  const queue = normalized.roomTiles.map((tile) => ({ row: tile.row, col: tile.col }))
  const directions = [
    { dr: -1, dc: 0 },
    { dr: 1, dc: 0 },
    { dr: 0, dc: -1 },
    { dr: 0, dc: 1 },
  ]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) continue
    directions.forEach((dir) => {
      const next = { row: current.row + dir.dr, col: current.col + dir.dc }
      if (!isWithinFarmyard(normalized, next)) return
      const key = localPositionKey(next)
      if (!selectedSet.has(key) || visited.has(key) || hasCanalBetween(normalized, current, next)) return
      visited.add(key)
      queue.push(next)
    })
  }
  const allConnected = Array.from(selectedSet).every((key) => visited.has(key))
  if (!allConnected) {
    return { ok: false, code: 'NOT_CONNECTED' }
  }
  if (rooms.some((room) => directions.some(({ dr, dc }) => {
    const neighbor = { row: room.row + dr, col: room.col + dc }
    return visited.has(localPositionKey(neighbor)) && hasCanalBetween(normalized, room, neighbor)
  }))) {
    return { ok: false, code: 'CANAL_THROUGH_HOUSE' }
  }
  return { ok: true, selectedKeys: selectedSet }
}

export const validateStableSelection = (
  player: PlayerFarmState,
  stables: { row: number; col: number }[],
  lockedKeys?: Set<string>,
): StableSelectionResult => {
  if (stables.length === 0) {
    return { ok: false, code: 'NO_SELECTION' }
  }
  const normalized = normalizePlayerFarm(player)
  const roomSet = new Set(normalized.roomTiles.map(localPositionKey))
  const fieldSet = new Set(
    (normalized.fields ?? []).map((field) => localPositionKey(field)),
  )
  const stableSet = new Set(
    (normalized.stableTiles ?? []).map((tile) => localPositionKey(tile)),
  )
  const terrainSet = new Set((normalized.farmTerrain ?? []).map(localPositionKey))
  const selectedSet = new Set<string>()
  for (const stable of stables) {
    if (!isWithinFarmyard(normalized, stable)) {
      return { ok: false, code: 'INVALID_POSITION' }
    }
    const key = localPositionKey(stable)
    if (selectedSet.has(key)) return { ok: false, code: 'INVALID_POSITION' }
    if (roomSet.has(key) || fieldSet.has(key) || stableSet.has(key) || terrainSet.has(key)) {
      return { ok: false, code: 'OCCUPIED' }
    }
    if (lockedKeys?.has(key)) {
      return { ok: false, code: 'LOCKED' }
    }
    selectedSet.add(key)
  }
  if (selectedSet.size === 0) {
    return { ok: false, code: 'NO_SELECTION' }
  }
  if (stableSet.size + selectedSet.size > MAX_STABLE_COUNT) {
    return { ok: false, code: 'LIMIT_REACHED' }
  }
  return { ok: true, selectedKeys: selectedSet }
}

export const computeFenceWoodCost = ({
  fenceCount, palisadeCount, extraWood = 0, freeFences = 0, costPolicy,
}: {
  fenceCount: number
  palisadeCount: number
  extraWood?: number
  freeFences?: number
  costPolicy?: FenceCostPolicy
}): number =>
  Math.max(0, fenceCount - freeFences) * (costPolicy?.fence?.wood ?? defaultFenceWoodCosts.fence)
  + palisadeCount * (costPolicy?.palisade?.wood ?? defaultFenceWoodCosts.palisade)
  + Math.max(0, extraWood) + Math.max(0, costPolicy?.fixedWood ?? 0)

export const validateFenceSelection = <T extends PlayerFarmState>(
  player: T,
  edges: string[],
  palisadeEdges: string[] = [],
  extraWood = 0,
  freeFences = 0,
  options: FenceValidationOptions = {},
  lockedKeys?: Set<string>,
): FenceValidationResult<T> => {
  const extraCost = Number.isFinite(extraWood) ? Math.max(0, extraWood) : 0
  const freeFenceCount = Number.isFinite(freeFences) ? Math.max(0, freeFences) : 0
  const normalized = normalizePlayerFarm(player)

  const allInputEdges = [...edges, ...palisadeEdges]
  const parsedEdges = allInputEdges.map((edge) => parseEdgeId(edge))
  if (
    parsedEdges.some((edge) => edge === null) ||
    allInputEdges.some((edge) => !isFarmyardEdge(normalized, edge))
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_EDGE',
        edges,
        palisadeEdges,
        newFenceEdges: [],
        newPalisadeEdges: [],
      },
    }
  }

  const fenceSet = new Set(edges)
  const conflictEdge = palisadeEdges.find((e) => fenceSet.has(e))
  if (conflictEdge) {
    return {
      ok: false,
      error: {
        code: 'EDGE_TYPE_CONFLICT',
        edges,
        palisadeEdges,
        newFenceEdges: [],
        newPalisadeEdges: [],
      },
    }
  }

  if (palisadeEdges.length > 0 && !options.allowPalisades) {
    return {
      ok: false,
      error: {
        code: 'PALISADES_NOT_UNLOCKED',
        edges,
        palisadeEdges,
        newFenceEdges: [],
        newPalisadeEdges: [],
      },
    }
  }

  const existingEdgeIds = new Set(
    (normalized.fenceSegments ?? []).map((s) => s.edge),
  )
  const newFenceEdges = Array.from(
    new Set(edges.filter((e) => !existingEdgeIds.has(e))),
  )
  const newPalisadeEdges = Array.from(
    new Set(palisadeEdges.filter((e) => !existingEdgeIds.has(e))),
  )

  const allowedSegmentTypes = options.allowedSegmentTypes
  const borrowedSourcePolicy = isBorrowedFenceSourcePolicy(options.sourcePolicy)
    ? options.sourcePolicy
    : undefined
  if (
    allowedSegmentTypes &&
    ((newFenceEdges.length > 0 && !allowedSegmentTypes.includes('fence')) ||
      (newPalisadeEdges.length > 0 && !allowedSegmentTypes.includes('palisade')))
  ) {
    return {
      ok: false,
      error: {
        code: 'SEGMENT_TYPE_NOT_ALLOWED',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }
  if (borrowedSourcePolicy && newPalisadeEdges.length > 0) {
    return {
      ok: false,
      error: {
        code: 'SEGMENT_TYPE_NOT_ALLOWED',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const boundError = (
    value: number,
    bounds: Bounds | undefined,
  ): 'TOO_FEW_FENCES' | 'TOO_MANY_FENCES' | undefined => {
    if (bounds?.min !== undefined && value < bounds.min) return 'TOO_FEW_FENCES'
    if (bounds?.max !== undefined && value > bounds.max) return 'TOO_MANY_FENCES'
    return undefined
  }
  const segmentBounds = options.segmentBounds
  const totalNewSegments = newFenceEdges.length + newPalisadeEdges.length
  const segmentError =
    boundError(newFenceEdges.length, segmentBounds?.fence) ??
    boundError(newPalisadeEdges.length, segmentBounds?.palisade) ??
    boundError(totalNewSegments, segmentBounds?.total)
  if (segmentError) {
    return {
      ok: false,
      error: {
        code: segmentError,
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }
  if (newFenceEdges.length === 0 && newPalisadeEdges.length === 0) {
    return {
      ok: false,
      error: {
        code: 'NO_NEW_FENCES',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const borrowedFenceSources = borrowedSourcePolicy ? options.fenceSources : undefined
  const borrowedDonorCounts = new Map<string, number>()
  if (borrowedSourcePolicy) {
    if (!borrowedFenceSources || typeof borrowedFenceSources !== 'object') {
      return {
        ok: false,
        error: {
          code: 'BORROWED_FENCE_SOURCE_REQUIRED',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
    const expectedEdges = new Set(newFenceEdges)
    const sourceEdges = Object.keys(borrowedFenceSources)
    const sourceEdgesMatch =
      sourceEdges.length === expectedEdges.size &&
      sourceEdges.every((edge) => expectedEdges.has(edge))
    if (!sourceEdgesMatch) {
      return {
        ok: false,
        error: {
          code: 'BORROWED_FENCE_SOURCE_INVALID',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
    for (const edge of newFenceEdges) {
      const donorId = borrowedFenceSources[edge]
      if (
        typeof donorId !== 'string' ||
        donorId === normalized.id ||
        borrowedSourcePolicy.donorCaps[donorId] === undefined
      ) {
        return {
          ok: false,
          error: {
            code: 'BORROWED_FENCE_SOURCE_INVALID',
            edges,
            palisadeEdges,
            newFenceEdges,
            newPalisadeEdges,
          },
        }
      }
      borrowedDonorCounts.set(donorId, (borrowedDonorCounts.get(donorId) ?? 0) + 1)
    }
    for (const [donorId, count] of borrowedDonorCounts) {
      const cap = borrowedSourcePolicy.donorCaps[donorId] ?? 0
      if (count > cap) {
        return {
          ok: false,
          error: {
            code: 'BORROWED_FENCE_DONOR_LIMIT_EXCEEDED',
            edges,
            palisadeEdges,
            newFenceEdges,
            newPalisadeEdges,
          },
        }
      }
    }
  }

  const invalidPalisade = newPalisadeEdges.find((e) => !isFarmyardBorderEdge(normalized, e))
  if (invalidPalisade) {
    return {
      ok: false,
      error: {
        code: 'PALISADE_NOT_ON_BORDER',
        edges,
        palisadeEdges,
        newFenceEdges: [],
        newPalisadeEdges: [],
      },
    }
  }

  const payableWoodCost = computeFenceWoodCost({
    fenceCount: newFenceEdges.length, palisadeCount: newPalisadeEdges.length,
    extraWood: extraCost, freeFences: freeFenceCount, costPolicy: options.costPolicy,
  })

  const existingFenceCount = borrowedSourcePolicy
    ? 0
    : (normalized.fenceSegments ?? []).filter((s) =>
        isOwnOrdinaryFenceSegment(s, normalized.id),
      ).length
  const ordinaryBuildLimit =
    options.ordinaryFenceBuildLimit ??
    (borrowedSourcePolicy ? borrowedFenceDonorCapTotal(borrowedSourcePolicy) : MAX_FENCES)
  if (existingFenceCount + newFenceEdges.length > ordinaryBuildLimit) {
    return {
      ok: false,
      error: {
        code: 'MAX_FENCES_EXCEEDED',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }
  if (
    options.availableOrdinaryFenceTokens !== undefined &&
    newFenceEdges.length > options.availableOrdinaryFenceTokens
  ) {
    return {
      ok: false,
      error: {
        code: 'MAX_FENCES_EXCEEDED',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const allNewEdges = [...newFenceEdges, ...newPalisadeEdges]
  const edgeSet = new Set([...existingEdgeIds, ...allNewEdges])
  const fencedRegions = computeFencedRegions(edgeSet, normalized).filter((region) => region.fenced)
  const boundaryEdges = new Set(fencedRegions.flatMap(({ tiles }) => getPhysicalEnclosingEdges(tiles)))
  if (allNewEdges.some((edge) => !boundaryEdges.has(edge))) {
    return {
      ok: false,
      error: {
        code: 'NO_ENCLOSED_AREA',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const previousPastureKeys = new Set(
    normalized.pastures.map((pasture) => regionKey(pasture.tiles)),
  )
  const previouslyFenced = computeFencedRegions(existingEdgeIds, normalized).filter((region) => region.fenced)
  const previouslyFencedKeys = new Set(previouslyFenced.map((region) => regionKey(region.tiles)))
  const changedRegions = fencedRegions.filter((region) =>
    !previouslyFencedKeys.has(regionKey(region.tiles)),
  )
  const allowedRegionKeys = options.allowedNewRegionTiles
    ? new Set(options.allowedNewRegionTiles.map(localPositionKey))
    : undefined
  if (allowedRegionKeys && (
    changedRegions.some(({ tiles }) => tiles.some((tile) => !allowedRegionKeys.has(localPositionKey(tile)))) ||
    previouslyFenced.some(({ tiles }) => getPhysicalEnclosingEdges(tiles).some((edge) => allNewEdges.includes(edge)))
  )) {
    return {
      ok: false,
      error: {
        code: 'PASTURE_BOUNDS_NOT_MET',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }
  const newRegionBounds = options.newRegionBounds
  if (newRegionBounds) {
    const count = changedRegions.length
    const totalSize = changedRegions.reduce((sum, region) => sum + region.tiles.length, 0)
    const countBounds = newRegionBounds.count
    const sizeBounds = newRegionBounds.totalSize
    const countTooLow = countBounds?.min !== undefined && count < countBounds.min
    const countTooHigh = countBounds?.max !== undefined && count > countBounds.max
    const sizeTooLow = sizeBounds?.min !== undefined && totalSize < sizeBounds.min
    const sizeTooHigh = sizeBounds?.max !== undefined && totalSize > sizeBounds.max
    if (countTooLow || countTooHigh || sizeTooLow || sizeTooHigh) {
      return {
        ok: false,
        error: {
          code: 'PASTURE_BOUNDS_NOT_MET',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
  }

  const roomSet = new Set(normalized.roomTiles.map(localPositionKey))
  const fieldSet = new Set(
    normalized.fields.map((field) =>
      localPositionKey({ row: field.row, col: field.col }),
    ),
  )
  const terrainSet = new Set((normalized.farmTerrain ?? []).map(localPositionKey))
  const occupiedRegion = changedRegions.find((region) =>
    region.tiles.some(
      (tile) => {
        const key = localPositionKey(tile)
        return roomSet.has(key) ||
          fieldSet.has(key) ||
          (terrainSet.has(key) && !options.allowTerrainInNewRegions)
      },
    ),
  )
  if (occupiedRegion) {
    return {
      ok: false,
      error: {
        code: 'ENCLOSED_TILE_OCCUPIED',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  if (lockedKeys && lockedKeys.size > 0) {
    const lockedRegion = changedRegions.find((region) =>
      region.tiles.some((tile) => lockedKeys.has(localPositionKey(tile))),
    )
    if (lockedRegion) {
      return {
        ok: false,
        error: {
          code: 'LOCKED',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
  }

  const pastureRegions = fencedRegions.filter((region) => {
    const key = regionKey(region.tiles)
    if (previouslyFencedKeys.has(key)) return previousPastureKeys.has(key)
    return !(
      options.suppressTerrainRegions &&
      region.tiles.some((tile) => terrainSet.has(localPositionKey(tile)))
    )
  })
  const pastures: Pasture[] = pastureRegions.map((region, index) => ({
    id: `pasture-${index + 1}`,
    tiles: region.tiles,
    animalType: null,
    animalCount: 0,
  }))
  const newPastures = pastures.filter((pasture) => {
    const pastureKey = regionKey(pasture.tiles)
    return !previousPastureKeys.has(pastureKey)
  })
  const newPastureCount = Math.max(0, pastures.length - normalized.pastures.length)
  const pastureBounds = options.pastureBounds
  const pastureCountError =
    boundError(newPastureCount, pastureBounds?.newPastures) ??
    boundError(newPastures.length, pastureBounds?.changedPastures)
  if (pastureCountError) {
    return {
      ok: false,
      error: {
        code: pastureCountError,
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }
  const sizeBounds = pastureBounds?.newPastureSize
  const pastureSizeError =
    sizeBounds &&
    newPastures
      .map((pasture) => boundError(getPastureSize(pasture), sizeBounds))
      .find((error): error is 'TOO_FEW_FENCES' | 'TOO_MANY_FENCES' => error !== undefined)
  if (pastureSizeError) {
    return {
      ok: false,
      error: {
        code: pastureSizeError,
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const newPastureBounds = options.newPastureBounds
  if (newPastureBounds) {
    const count = newPastures.length
    const totalSize = newPastures.reduce((sum, pasture) => sum + getPastureSize(pasture), 0)
    const countBounds = newPastureBounds.count
    const sizeBounds = newPastureBounds.totalSize
    const countTooLow = countBounds?.min !== undefined && count < countBounds.min
    const countTooHigh = countBounds?.max !== undefined && count > countBounds.max
    const sizeTooLow = sizeBounds?.min !== undefined && totalSize < sizeBounds.min
    const sizeTooHigh = sizeBounds?.max !== undefined && totalSize > sizeBounds.max
    if (countTooLow || countTooHigh || sizeTooLow || sizeTooHigh) {
      return {
        ok: false,
        error: {
          code: 'PASTURE_BOUNDS_NOT_MET',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
  }

  if (options.connectionPolicy !== 'allowDisconnected') {
    const oldTiles = new Set(previouslyFenced.flatMap(({ tiles }) => tiles.map(localPositionKey)))
    const additions = changedRegions.flatMap(({ tiles }) => tiles).filter((tile) => !oldTiles.has(localPositionKey(tile)))
    const anchors = previouslyFenced
      .filter(({ tiles }) => needsPhysicalFence(tiles, normalized))
      .flatMap(({ tiles }) => tiles)
    if (keepConnectedPositions(additions, anchors).length !== additions.length) {
      return {
        ok: false,
        error: {
          code: 'FENCE_NOT_CONNECTED',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
  }

  if (
    !options.skipPayment &&
    (normalized.resources?.wood ?? 0) < payableWoodCost
  ) {
    return {
      ok: false,
      error: {
        code: 'NOT_ENOUGH_WOOD',
        edges,
        palisadeEdges,
        newFenceEdges,
        newPalisadeEdges,
      },
    }
  }

  const newSegments: FenceSegment[] = [
    ...newFenceEdges.map((edge) => ({
      edge,
      type: 'fence' as const,
      source: borrowedSourcePolicy
        ? { kind: 'borrowed' as const, ownerPlayerId: borrowedFenceSources![edge]! }
        : { kind: 'own' as const, ownerPlayerId: normalized.id },
    })),
    ...newPalisadeEdges.map((edge) => ({
      edge,
      type: 'palisade' as const,
      source: { kind: 'own' as const, ownerPlayerId: normalized.id },
    })),
  ]
  const updated: PlayerFarmState = {
    ...normalized,
    resources: {
      ...normalized.resources,
      wood: options.skipPayment
        ? (normalized.resources?.wood ?? 0)
        : (normalized.resources?.wood ?? 0) - payableWoodCost,
    },
    fenceSegments: [...(normalized.fenceSegments ?? []), ...newSegments],
    pastures,
  }
  const unplacedAnimals = settlePastureAnimals(updated, normalized, options.nonPastureAnimalCounts)
  if (options.preserveAnimalTotals) {
    if (Object.keys(unplacedAnimals).length > 0 && !options.canHouseAllAnimals?.(updated)) {
      return {
        ok: false,
        error: {
          code: 'ANIMAL_CAPACITY_INSUFFICIENT',
          edges,
          palisadeEdges,
          newFenceEdges,
          newPalisadeEdges,
        },
      }
    }
  }
  return {
    ok: true,
    player: updated as T,
    newFenceEdges,
    newPalisadeEdges,
    newPastures,
    payableWoodCost,
  }
}

export type FenceSpec = {
  edges: string[]
  palisadeEdges?: string[]
  extraWood?: number
  freeFences?: number
  fenceSources?: Record<string, string>
  options?: FenceValidationOptions
  lockedKeys?: Set<string>
}

export class Farmyard {
  private readonly player: PlayerState
  private readonly state: Readonly<GameState>
  private readonly nonPastureAnimalCounts?: () => Partial<Record<AnimalKey, number>>
  private readonly canHouseAllAnimals?: (player: PlayerFarmState) => boolean

  constructor(
    player: PlayerState,
    state: Readonly<GameState>,
    nonPastureAnimalCounts?: () => Partial<Record<AnimalKey, number>>,
    canHouseAllAnimals?: (player: PlayerFarmState) => boolean,
  ) {
    this.player = player
    this.state = state
    this.nonPastureAnimalCounts = nonPastureAnimalCounts
    this.canHouseAllAnimals = canHouseAllAnimals
  }

  protected getState(): Readonly<GameState> {
    return this.state
  }

  canPlow(
    coord: FarmTilePosition | undefined,
    lockedKeys?: Set<string>,
    options?: PlowValidationOptions,
  ): PlowValidationResult<PlayerState> {
    return validatePlowSelection(this.player, coord, lockedKeys, options)
  }

  canSow(
    selection: { fields: SowSelection[] },
    options?: SowValidationOptions,
  ): SowValidationResult<PlayerState> {
    return validateSowSelection(this.player, selection.fields, options)
  }

  canBuildFence(spec: FenceSpec): FenceValidationResult<PlayerState> {
    const options = {
      ...(spec.options ?? {}),
      ...(spec.fenceSources === undefined ? {} : { fenceSources: spec.fenceSources }),
      ...(this.nonPastureAnimalCounts ? { nonPastureAnimalCounts: this.nonPastureAnimalCounts() } : {}),
      canHouseAllAnimals: this.canHouseAllAnimals,
    }
    return validateFenceSelection(
      this.player,
      spec.edges,
      spec.palisadeEdges ?? [],
      spec.extraWood ?? 0,
      spec.freeFences ?? 0,
      options,
      spec.lockedKeys,
    )
  }

  canBuildRoom(
    rooms: FarmTilePosition | FarmTilePosition[],
    lockedKeys?: Set<string>,
  ): RoomSelectionResult {
    const list = Array.isArray(rooms) ? rooms : [rooms]
    return validateRoomSelection(this.player, list, lockedKeys)
  }

  canBuildStable(
    stables: FarmTilePosition | FarmTilePosition[],
    lockedKeys?: Set<string>,
  ): StableSelectionResult {
    const list = Array.isArray(stables) ? stables : [stables]
    return validateStableSelection(this.player, list, lockedKeys)
  }

  pastures(): PastureView[] {
    return getPastureViews(this.player)
  }

  emptyFences(): string[] {
    return (this.player.fenceSegments ?? []).map((s) => s.edge)
  }
}
