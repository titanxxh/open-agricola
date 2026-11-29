import { FIELD_CROPS, type FieldCrop } from '../contract/field-crops'
import { commitFirstAvailableRoom } from './farm-operations'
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
  getFarmyardTileKeySet,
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
import { computeFencedRegions } from './farmyard-regions.ts'
import { BASE_SOW_AMOUNT } from './sow-amount.ts'

export { computeFencedRegions } from './farmyard-regions.ts'
export const defaultFenceWoodCosts = { fence: 1, palisade: 2 } as const

// ---------------------------------------------------------------------------
// Local farm validation types for the inlined validators. These mirror the
// shapes previously exported from `shared/logic/farm/fence-validation.ts`. We keep
// `PlayerFarmState` separate from `PlayerState` because validators are
// generic over `T extends PlayerFarmState` and several callers pass
// stripped-down farm-only objects (rather than full `PlayerState`).
// ---------------------------------------------------------------------------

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
    begging: number
  }
  rooms: number
  houseType: 'wood' | 'clay' | 'stone'
  fields: FarmField[]
  farmyardExtensions?: PlayerState['farmyardExtensions']
  roomTiles: FarmTilePosition[]
  stableTiles: FarmTilePosition[]
  farmTerrain?: PlayerState['farmTerrain']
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
  /** Authoritative zone aggregation supplied by PlayerBoard, independent of card storage. */
  nonPastureAnimalCounts?: Partial<Record<AnimalKey, number>>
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
    | 'NOT_ENOUGH_SEEDS'
    | 'INVALID_CROP'
}

export type SowValidationResult<T extends PlayerFarmState = PlayerFarmState> =
  | { ok: true; player: T }
  | { ok: false; error: SowValidationError }

type SowValidationOptions = {
  /** Selection cap, counted by LOGICAL GROUP (extra-field same groupKey merges to 1). */
  maxSelections?: number
  /** Seed cap, counted by distinct sowing slots rather than logical fields. */
  maxSeedSelections?: number
  /** Minimum selected logical fields. Defaults to 1 to preserve ordinary sow validation. */
  minSelections?: number
  allowedFieldKeys?: ReadonlySet<string>
  excludedFields?: FarmTilePosition[]
  /** Extra sowable fields keyed by position, with their allowed crops. */
  extraAllowedCrops?: Map<string, SowSelection['crop'][]>
  /** Extra sowable fields' logical-field group keys. Multi-slot virtual tiles
   *  with the same groupKey count as 1 selection towards maxSelections. */
  extraGroupKeys?: Map<string, string>
  /** Normal field allowed crops. Defaults to ['grain','vegetable']. Caller
   *  should derive from `getOrdinaryFieldCrops()` and `actionContext.cropType`. */
  normalFieldAllowedCrops?: SowSelection['crop'][]
  /** Final goods per sown farmyard field, keyed by position; defaults to `BASE_SOW_AMOUNT`. */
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

// ---------------------------------------------------------------------------
// Local geometry helpers (previously private in legacy modules).
// ---------------------------------------------------------------------------

const MAX_FENCES = 15
const MAX_STABLE_COUNT = 4

const localPositionKey = (pos: FarmTilePosition) => `${pos.row}-${pos.col}`

const regionKey = (tiles: FarmTilePosition[]) =>
  tiles.map(localPositionKey).sort().join('|')

const getEdgeVertices = (edgeId: string): FarmTilePosition[] => {
  const parsed = parseEdgeId(edgeId)
  if (!parsed) return []
  const { type, row, col } = parsed
  if (type === 'H') {
    return [
      { row, col },
      { row, col: col + 1 },
    ]
  }
  return [
    { row, col },
    { row: row + 1, col },
  ]
}

// ---------------------------------------------------------------------------
// Public utility helpers (formerly in `shared/logic/farm/fence-validation.ts`
// and `shared/logic/farm.ts`). Exported so callers and tests can reference
// them without going through the `Farmyard` class wrapper.
// ---------------------------------------------------------------------------

export const getAllEdgeIds = (player?: Pick<PlayerFarmState, 'farmyardExtensions'>) =>
  getFarmyardEdgeIds(player)

export function normalizePlayerFarm<T extends PlayerFarmState>(player: T): T {
  const desiredRooms = player.rooms ?? 2
  const roomTiles =
    player.roomTiles && player.roomTiles.length > 0
      ? [...player.roomTiles]
      : createDefaultRoomTiles(desiredRooms)
  const farmyardExtensions = player.farmyardExtensions ?? []
  const farmyardTileKeys = getFarmyardTileKeySet({ farmyardExtensions })
  if (roomTiles.length < desiredRooms) {
    const used = new Set(roomTiles.map(localPositionKey))
    getFarmyardTilePositions({ farmyardExtensions }).forEach((pos) => {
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
  const allPositions = getFarmyardTilePositions({ farmyardExtensions })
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

const enforcePastureAnimalCapacity = (
  player: PlayerFarmState,
  sourcePlayer: PlayerFarmState = player,
  assignedNonPastureAnimals?: Partial<Record<AnimalKey, number>>,
) => {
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
  // A region that keeps its tiles keeps its stables, capacity and assignment.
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
    // An empty pasture takes the first species left; a held species tops up its own pastures.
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
  // Keeping assignments never houses fewer animals than refilling every pasture from scratch.
  const kept = settle(true)
  const refilled = settle(false)
  const chosen = refilled.placed > kept.placed ? refilled : kept
  ;(player.pastures ?? []).forEach((pasture, index) => setPastureAnimalCounts(pasture, chosen.layout[index]!))
  animalTypes.forEach((animalType) => {
    const pastureCount = player.pastures
      .reduce((sum, pasture) => sum + (getPastureAnimalCounts(pasture)[animalType] ?? 0), 0)
    player.resources[animalType] =
      pastureCount +
      Math.min(nonPastureTotals[animalType] ?? 0, player.resources?.[animalType] ?? 0)
  })
}

// ---------------------------------------------------------------------------
// Validators (inlined from `shared/logic/farm/{plow,sow,fence,validators}.ts`).
// ---------------------------------------------------------------------------

const getFencedTileKeys = (player: PlayerFarmState) => {
  const edgeSet = new Set((player.fenceSegments ?? []).map((s) => s.edge))
  if (edgeSet.size === 0) return new Set<string>()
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
      if (!selectedSet.has(key) || visited.has(key)) return
      visited.add(key)
      queue.push(next)
    })
  }
  const allConnected = Array.from(selectedSet).every((key) => visited.has(key))
  if (!allConnected) {
    return { ok: false, code: 'NOT_CONNECTED' }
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

  const existingEdges = new Set(existingEdgeIds)
  const allNewEdges = [...newFenceEdges, ...newPalisadeEdges]
  if (existingEdges.size > 0 && options.connectionPolicy !== 'allowDisconnected') {
    const existingVertices = new Set(
      Array.from(existingEdges).flatMap((edge) =>
        getEdgeVertices(edge).map(localPositionKey),
      ),
    )
    const connects = allNewEdges.some((edge) =>
      getEdgeVertices(edge).some((vertex) =>
        existingVertices.has(localPositionKey(vertex)),
      ),
    )
    if (!connects) {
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

  const edgeSet = new Set([...existingEdges, ...allNewEdges])
  const regions = computeFencedRegions(edgeSet, normalized)
  const fencedRegions = regions.filter((region) => region.fenced)
  if (fencedRegions.length === 0) {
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
  // A region that was already fenced and keeps the same tiles is not built by this
  // selection. It keeps what it was: a pasture stays one, and an enclosure that was
  // not a pasture (a card fenced terrain into it) is neither judged again nor promoted.
  const previouslyFencedKeys = new Set(
    computeFencedRegions(existingEdges, normalized)
      .filter((region) => region.fenced)
      .map((region) => regionKey(region.tiles)),
  )
  const changedRegions = fencedRegions.filter((region) =>
    !previouslyFencedKeys.has(regionKey(region.tiles)),
  )
  const allowedRegionKeys = options.allowedNewRegionTiles
    ? new Set(options.allowedNewRegionTiles.map(localPositionKey))
    : undefined
  if (
    allowedRegionKeys &&
    changedRegions.some((region) =>
      region.tiles.some((tile) => !allowedRegionKeys.has(localPositionKey(tile))),
    )
  ) {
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
    const lockedRegion = fencedRegions.find((region) =>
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
  const animalTotalsBefore = {
    sheep: normalized.resources?.sheep ?? 0,
    boar: normalized.resources?.boar ?? 0,
    cattle: normalized.resources?.cattle ?? 0,
  }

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
  enforcePastureAnimalCapacity(updated, normalized, options.nonPastureAnimalCounts)
  if (options.preserveAnimalTotals) {
    const animalTotalsAfter = {
      sheep: updated.resources?.sheep ?? 0,
      boar: updated.resources?.boar ?? 0,
      cattle: updated.resources?.cattle ?? 0,
    }
    if (
      animalTotalsBefore.sheep !== animalTotalsAfter.sheep ||
      animalTotalsBefore.boar !== animalTotalsAfter.boar ||
      animalTotalsBefore.cattle !== animalTotalsAfter.cattle
    ) {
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

// ---------------------------------------------------------------------------
// Build-room helper (formerly `shared/logic/farm/build-room-helper.ts`).
// ---------------------------------------------------------------------------

/**
 * Try to add one room tile at any free farmyard position.
 * Increments player.rooms and pushes to player.roomTiles on success.
 * Used by future-meeples roomType resolution (B14 Hawktower at round 12).
 */
export const tryAddRoomTile = (
  player: PlayerState,
  _type: 'wood' | 'clay' | 'stone',
): boolean => {
  return commitFirstAvailableRoom(player) !== undefined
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

/**
 * View of a player's farmyard. Owns farm-validation/query logic. Query
 * methods do NOT mutate the underlying `PlayerState` (mutation contract by
 * convention).
 */
export class Farmyard {
  private readonly player: PlayerState
  private readonly state: Readonly<GameState>
  private readonly nonPastureAnimalCounts?: () => Partial<Record<AnimalKey, number>>

  constructor(
    player: PlayerState,
    state: Readonly<GameState>,
    nonPastureAnimalCounts?: () => Partial<Record<AnimalKey, number>>,
  ) {
    this.player = player
    this.state = state
    this.nonPastureAnimalCounts = nonPastureAnimalCounts
  }

  /** Underlying state (escape hatch for downstream migrations). */
  protected getState(): Readonly<GameState> {
    return this.state
  }

  /**
   * Validate a single plow tile selection. `coord` may be undefined to
   * mirror legacy `validatePlowSelection` behavior — that returns
   * `NO_SELECTION` rather than throwing.
   */
  canPlow(
    coord: FarmTilePosition | undefined,
    lockedKeys?: Set<string>,
    options?: PlowValidationOptions,
  ): PlowValidationResult<PlayerState> {
    return validatePlowSelection(this.player, coord, lockedKeys, options)
  }

  /** Validate a sow selection (one or more fields with crop assignments). */
  canSow(
    selection: { fields: SowSelection[] },
    options?: SowValidationOptions,
  ): SowValidationResult<PlayerState> {
    return validateSowSelection(this.player, selection.fields, options)
  }

  /** Validate a fence-build spec (edges + optional palisades). */
  canBuildFence(spec: FenceSpec): FenceValidationResult<PlayerState> {
    const options = {
      ...(spec.options ?? {}),
      ...(spec.fenceSources === undefined ? {} : { fenceSources: spec.fenceSources }),
      ...(this.nonPastureAnimalCounts ? { nonPastureAnimalCounts: this.nonPastureAnimalCounts() } : {}),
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

  /**
   * Validate a room-build selection. Accepts either a single tile or an
   * array of contiguous tiles (multi-room build, e.g. via construct.ts
   * with cards that reduce per-room cost).
   */
  canBuildRoom(
    rooms: FarmTilePosition | FarmTilePosition[],
    lockedKeys?: Set<string>,
  ): RoomSelectionResult {
    const list = Array.isArray(rooms) ? rooms : [rooms]
    return validateRoomSelection(this.player, list, lockedKeys)
  }

  /**
   * Validate a stable-build selection. Accepts either a single tile or
   * an array of tiles (multi-stable build via stables.ts with cards
   * granting extra stables in one action).
   */
  canBuildStable(
    stables: FarmTilePosition | FarmTilePosition[],
    lockedKeys?: Set<string>,
  ): StableSelectionResult {
    const list = Array.isArray(stables) ? stables : [stables]
    return validateStableSelection(this.player, list, lockedKeys)
  }

  /** Derived pasture view (projected from `player.pastures`). */
  pastures(): PastureView[] {
    return getPastureViews(this.player)
  }

  /** Currently-placed fence edges (raw edge IDs). */
  emptyFences(): string[] {
    return (this.player.fenceSegments ?? []).map((s) => s.edge)
  }
}
