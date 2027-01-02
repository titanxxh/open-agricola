import type { ClientInteractionState } from '../../shared/contract/protocol/game'
import type { AnimalZoneCapacity } from '../../shared/contract/animal-zone-capacity'
import { ALL_ANIMAL_KEYS, type AnimalKey } from '../../shared/contract/animals'
import type {
  ActionSpace,
  CardResourceStats,
  CropStack,
  ChoiceFarmTarget,
  FarmTilePosition,
  FarmPositionSelectionTarget,
  FutureMeepleResourceMap,
  GameState,
  InteractionAnimalReorgZone,
  InteractionFarmSelection,
  InteractionSelection,
  PlayerState,
  Resource,
} from '../../shared/contract/types'
import { REAL_RESOURCE_KEYS } from '../../shared/contract/resource-keys'
import type { Locale } from '../../shared/i18n'
import { translateCardText } from '../components/common/cardText'
import { getPlayerDisplayName } from '../utils/player-name'
import {
  getAdjacentTilesForEdge,
  getFarmyardBounds,
  getFarmyardTileKeySet,
  parsePositionKey,
  positionKey,
} from '../../shared/domain/farm'
import { hasCanalBetween, riverEdgeIds } from '../../shared/domain/canals'
import { getMillLevel } from '../../shared/domain/mills'
import type { BoardMarker, CardStatePresentation, PublicCardMarker } from '../../shared/contract/card-state'
import { getLeftBoardActionSpaceId } from '../../shared/cards/helpers/round-action-topology'
import type { ParentCardId } from '../../shared/parents'
import type { AnimalReorgState, ExtraSowTarget, PendingAnimalReorg, PendingSowCrop } from '../types/ui'
import {
  buildBorrowedPlayedCardDisplays,
  buildCardDisplayMap,
  buildFarmCardDisplayMap,
  buildPastureDisplayMap,
  buildStableDisplayMap,
  computeReorgAvailableAnimals,
  type BorrowedPlayedCardDisplay,
  type CardAnimalDisplay,
} from './hooks/use-animal-reorg-flow'

export type FarmBoardProjectionCell = {
  key: string
  type: 'tile' | 'post' | 'fence-h' | 'fence-v' | 'void'
  tileRow?: number
  tileCol?: number
  fenceId?: string
  postId?: string
  tileKey?: string
  isRoom?: boolean
  isField?: boolean
  isStable?: boolean
  fieldInfo?: FarmBoardProjectionFieldInfo
  terrain?: NonNullable<PlayerState['farmTerrain']>[number]
  terrainMarkers?: FarmBoardProjectionTerrainMarker[]
  isPendingRoom?: boolean
  isPendingStable?: boolean
  isRoomSelectable?: boolean
  isStableSelectable?: boolean
  isPositionSelectable?: boolean
  sowSelectableCrops?: PendingSowCrop[]
  isLocked?: boolean
  treeWood?: number
  mill?: FarmBoardProjectionMill
}

export type FarmBoardProjectionMill = { cardId: string; level: number; goods: [string, number][] }

export type FarmBoardProjectionFieldInfo = { stacks: CropStack[]; food?: number }
export type FarmBoardProjectionAnimalDisplay = {
  animalType: AnimalKey | null
  animalCount: number
  animalCounts?: Partial<Record<AnimalKey, number>>
  allowedAnimalType?: AnimalKey | null
  maxAnimalTypes?: number
  capacity?: number
  reservedCapacity?: AnimalZoneCapacity['reservedCapacity']
}
export type FarmBoardProjectionPastureTile = { pastureId: string; isCorner: boolean }
export type FarmBoardProjectionAnimalTotals = Record<AnimalKey, number>
export type FarmBoardProjectionCardType = 'occupation' | 'minor' | 'major'
export type FarmBoardProjectionParentCardDisplay = {
  id: ParentCardId
  infobox?: string
  completedTier?: 1 | 2 | 3
}
export type FarmBoardProjectionPlayedCardDisplay = {
  cardId: string
  rawId: string
  cardType: FarmBoardProjectionCardType
  infobox?: string
  infoboxParts?: CardStatePresentation['infoboxParts']
  displayCounters: Record<string, number>
  resourceStats?: CardResourceStats
  stack: string[]
  cardStacks: CropStack[] | null
  cardStackSelectionTiles: (FarmTilePosition | null)[]
  heldWorkerId?: string
  pledgedBy?: string
  resourceGroups: NonNullable<CardStatePresentation['resourceGroups']>
  animalMarkers: NonNullable<CardStatePresentation['animalMarkers']>
}
export type FarmBoardProjectionCardFieldTarget = {
  tile: FarmPositionSelectionTarget
  stacks: CropStack[]
}
export type FarmBoardProjectionTerrainMarker = {
  row: number
  col: number
  kind: string
  workerId?: string
  resources?: Partial<Resource>
  bonusVp?: number
  sourceCard?: string
}
export type ActionBoardPlayerDisplay = Pick<PlayerState, 'id' | 'name' | 'color'>
export type ActionSpaceReservationDisplay = ActionBoardPlayerDisplay & { sourceCardId: string }
export type ActionSpaceAttachmentDisplay = ActionBoardPlayerDisplay & {
  resource: keyof FutureMeepleResourceMap
  amount: number
}
export type BoardMarkerDisplay = ActionBoardPlayerDisplay & BoardMarker & { sourceCardId: string }
export type ActionBoardProjection = {
  actionSpaceReservations: Map<string, ActionSpaceReservationDisplay[]>
  actionSpaceAttachments: Map<string, ActionSpaceAttachmentDisplay[]>
  boardMarkers: BoardMarkerDisplay[]
  leftActionNames: Map<string, string>
}
export type ActionBoardProjectionInput = {
  locale: Locale
  players: PlayerState[]
  baseActions: ActionSpace[]
  roundSlots: readonly { round: number; action?: ActionSpace }[]
  currentRound: number
}

export type FarmBoardProjection = {
  farmCells: FarmBoardProjectionCell[]
  farmGridColumns: number
  roomPositions: Set<string>
  fieldMap: Map<string, FarmBoardProjectionFieldInfo>
  stablePositions: Set<string>
  pendingRoomSet: Set<string>
  pendingStableSet: Set<string>
  roomSelectableSet: Set<string>
  stableSelectableSet: Set<string>
  specialStableSelectableSet: Set<string>
  pendingSpecialStableKey: string | null
  builtSpecialStableKeys: Set<string>
  positionSelectableSet: Set<string>
  sowSelectableMap: Map<string, PendingSowCrop[]>
  extraSowTargets: ExtraSowTarget[]
  cardFieldTargets: FarmBoardProjectionCardFieldTarget[]
  existingFenceSet: Set<string>
  fenceSelectableSet: Set<string>
  waterways: Map<string, 'river' | 'canal'>
  pastureTiles: Map<string, FarmBoardProjectionPastureTile>
  pastureDisplayMap: Map<string, FarmBoardProjectionAnimalDisplay>
  pastureCapacityMap: Map<string, number>
  houseDisplayMap: Map<string, FarmBoardProjectionAnimalDisplay>
  stableDisplayMap: Map<string, FarmBoardProjectionAnimalDisplay & { capacity: number }>
  cardDisplayMap: Map<string, CardAnimalDisplay>
  farmCardDisplayMap: Map<string, CardAnimalDisplay[]>
  borrowedPlayedCardDisplays: BorrowedPlayedCardDisplay[]
  reorgRemaining: FarmBoardProjectionAnimalTotals | null
  lockedTileKeys: Set<string>
  publicCardMarkers: (PublicCardMarker & { cardId: string })[]
  farmTerrainMarkerMap: Map<string, FarmBoardProjectionTerrainMarker[]>
  parentCardDisplays: FarmBoardProjectionParentCardDisplay[]
  playedCardDisplays: FarmBoardProjectionPlayedCardDisplay[]
}

export type FarmBoardProjectionInput = {
  displayPlayer: (PlayerState & { lockedFarmTileKeys?: readonly string[]; playedCardChronology?: readonly string[] }) | null | undefined
  interaction: ClientInteractionState
  farmInteraction?: InteractionFarmSelection | null
  selectionInteraction: InteractionSelection | null | undefined
  players?: readonly Pick<PlayerState, 'id'>[]
  state?: GameState | null
  pastureCapacities?: Record<string, Record<string, number>>
  animalReorg?: AnimalReorgState | null
  pendingAnimalReorg?: PendingAnimalReorg | null
  pendingRoomTiles?: readonly FarmTilePosition[]
  pendingStableTiles?: readonly FarmTilePosition[]
  pendingSpecialStable?: FarmTilePosition | null
  extraPositionSelectableSet?: ReadonlySet<string>
  farmChoiceTargets?: readonly ChoiceFarmTarget[]
}

type DisplayPlayerWithSpecialStables = PlayerState & {
  specialStables?: readonly { position: FarmTilePosition }[]
}

const emptyAnimalTotals = (): FarmBoardProjectionAnimalTotals =>
  ALL_ANIMAL_KEYS.reduce((acc, animal) => {
    acc[animal] = 0
    return acc
  }, {} as FarmBoardProjectionAnimalTotals)

const animalCountsTotal = (counts: Partial<Record<AnimalKey, number>>) =>
  ALL_ANIMAL_KEYS.reduce((sum, animal) => sum + Math.max(0, counts[animal] ?? 0), 0)

const cardPresentation = (player: PlayerState): Record<string, CardStatePresentation> =>
  (player as PlayerState & { cardStatePresentation?: Record<string, CardStatePresentation> }).cardStatePresentation ?? {}

const readFarmTerrainMarkers = (player: PlayerState): FarmBoardProjectionTerrainMarker[] => [
  ...(player.farmyardSpaceStates ?? []).flatMap(({ spaceKey, kind, resources, bonusVp, pastureBorder, sourceCardId }) => {
    const tile = parsePositionKey(spaceKey)
    return tile && (resources || bonusVp || pastureBorder)
      ? [{ ...tile, kind: pastureBorder ? 'arrow' : kind, resources, bonusVp, sourceCard: sourceCardId }]
      : []
  }),
  ...Object.entries(cardPresentation(player)).flatMap(([cardId, facts]) =>
    (facts.farmTerrainMarkers ?? []).map((marker) => ({
      ...marker,
      ...(REAL_RESOURCE_KEYS.some((key) => key === marker.kind) ? { resources: { [marker.kind]: 1 } } : {}),
      sourceCard: cardId,
    })),
  ),
]

const buildFarmTerrainMarkerMap = (
  displayPlayer: PlayerState | null | undefined,
): Map<string, FarmBoardProjectionTerrainMarker[]> => {
  const map = new Map<string, FarmBoardProjectionTerrainMarker[]>()
  if (!displayPlayer) return map
  readFarmTerrainMarkers(displayPlayer).forEach((marker) => {
    const key = `${marker.row}-${marker.col}`
    map.set(key, [...(map.get(key) ?? []), marker])
  })
  return map
}

const splitPlayedCardKey = (cardId: string): { rawId: string; cardType: FarmBoardProjectionCardType } => {
  const [kind, rawId] = cardId.includes(':') ? cardId.split(':') : ['', cardId]
  if (kind === 'occupation') return { rawId, cardType: 'occupation' }
  if (kind === 'minor') return { rawId, cardType: 'minor' }
  return { rawId, cardType: 'major' }
}

const buildParentCardDisplays = (
  displayPlayer: PlayerState | null | undefined,
): FarmBoardProjectionParentCardDisplay[] => {
  if (!displayPlayer?.parentCards) return []
  return [displayPlayer.parentCards.mother, displayPlayer.parentCards.father]
    .filter((id): id is ParentCardId => !!id)
    .map((id) => ({
      id,
      infobox: cardPresentation(displayPlayer)[id]?.infobox,
      completedTier: cardPresentation(displayPlayer)[id]?.completedTier,
    }))
}

const buildPlayedCardDisplays = (
  displayPlayer: FarmBoardProjectionInput['displayPlayer'],
  selectionInteraction: InteractionSelection | null | undefined,
  farmChoiceTargets: readonly ChoiceFarmTarget[],
): FarmBoardProjectionPlayedCardDisplay[] => {
  if (!displayPlayer) return []
  return (displayPlayer.playedCardChronology ?? []).map((cardId) => {
    const { rawId, cardType } = splitPlayedCardKey(cardId)
    const facts = cardPresentation(displayPlayer)[rawId]
    const cardStacks = facts?.cropLayers?.map((layer) => layer.stack) ?? null
    const cardSelectionTargets = [
      ...(selectionInteraction?.kind === 'farm-position' ? selectionInteraction.selectablePositions : []),
      ...farmChoiceTargets.filter((target) => target.playerId === displayPlayer.id).flatMap((target) => target.positions),
    ].filter((position) => position.sourceCard === rawId)
    return {
      cardId,
      rawId,
      cardType,
      infobox: facts?.infobox,
      ...(facts?.infoboxParts ? { infoboxParts: facts.infoboxParts } : {}),
      displayCounters: facts?.counters ?? {},
      resourceStats: facts?.resourceStats,
      stack: facts?.stack ?? [],
      resourceGroups: facts?.resourceGroups ?? [],
      cardStacks,
      cardStackSelectionTiles: facts?.cropLayers?.map((layer) =>
        layer.top ? cardSelectionTargets.find((position) => position.cardFieldSlot === layer.slotIndex) ?? null : null,
      ) ?? cardStacks?.map(() => null) ?? [],
      heldWorkerId: facts?.heldWorkerId,
      ...(facts?.pledge ? { pledgedBy: facts.pledge.sourceCardId } : {}),
      animalMarkers: facts?.animalMarkers ?? [],
    }
  })
}

const buildCardFieldTargets = (
  player: FarmBoardProjectionInput['displayPlayer'],
  selection: InteractionSelection | null | undefined,
  choiceTargets: readonly ChoiceFarmTarget[],
): FarmBoardProjectionCardFieldTarget[] => {
  if (!player) return []
  const positions = [
    ...(selection?.kind === 'farm-position' ? selection.selectablePositions : []),
    ...choiceTargets.filter(target => target.playerId === player.id).flatMap(target => target.positions),
  ]
  const targets = new Map<string, FarmBoardProjectionCardFieldTarget>()
  for (const tile of positions) {
    if (!tile.sourceCard) continue
    const key = positionKey(tile)
    if (targets.has(key)) continue
    const stacks = (cardPresentation(player)[tile.sourceCard]?.cropLayers ?? [])
      .filter(layer => (layer.slotIndex ?? 0) === (tile.cardFieldSlot ?? 0))
      .map(layer => layer.stack)
    targets.set(key, { tile, stacks })
  }
  return [...targets.values()]
}

const zoneAnimalCounts = (zone: InteractionAnimalReorgZone) => {
  const counts = emptyAnimalTotals()
  for (const animal of ALL_ANIMAL_KEYS) {
    counts[animal] = Math.max(0, Math.floor(zone.animalCounts?.[animal] ?? 0))
  }
  if (animalCountsTotal(counts) > 0) return counts
  if (zone.animalType) counts[zone.animalType] = Math.max(0, Math.floor(zone.animalCount ?? 0))
  return counts
}

const addAnimalCounts = (
  target: FarmBoardProjectionAnimalTotals,
  counts: Partial<Record<AnimalKey, number>>,
) => {
  for (const animal of ALL_ANIMAL_KEYS) {
    target[animal] += counts[animal] ?? 0
  }
}

const buildFarmCells = (
  displayPlayer: PlayerState,
  interaction: ClientInteractionState,
  selectionInteraction: InteractionSelection | null | undefined,
  players: readonly Pick<PlayerState, 'id'>[],
) => {
  const bounds = { ...getFarmyardBounds(displayPlayer) }
  const tileKeys = new Set(getFarmyardTileKeySet(displayPlayer))
  const pendingSelectionTiles =
    interaction.stateId === 'wait' &&
    selectionInteraction?.kind === 'farm-position' &&
    players[interaction.playerIndex]?.id === displayPlayer.id
      ? selectionInteraction.selectablePositions.filter((position) => !position.sourceCard)
      : []
  pendingSelectionTiles.forEach((tile) => {
    tileKeys.add(positionKey(tile))
    bounds.minRow = Math.min(bounds.minRow, tile.row)
    bounds.maxRow = Math.max(bounds.maxRow, tile.row)
    bounds.minCol = Math.min(bounds.minCol, tile.col)
    bounds.maxCol = Math.max(bounds.maxCol, tile.col)
  })
  const rows = (bounds.maxRow - bounds.minRow + 1) * 2 + 1
  const cols = (bounds.maxCol - bounds.minCol + 1) * 2 + 1
  const cells: FarmBoardProjectionCell[] = []
  const hasAdjacentTileForPost = (boundaryRow: number, boundaryCol: number) =>
    [
      { row: boundaryRow - 1, col: boundaryCol - 1 },
      { row: boundaryRow - 1, col: boundaryCol },
      { row: boundaryRow, col: boundaryCol - 1 },
      { row: boundaryRow, col: boundaryCol },
    ].some((tile) => tileKeys.has(positionKey(tile)))
  const hasAdjacentTileForEdge = (edgeId: string) =>
    getAdjacentTilesForEdge(edgeId).some((tile: FarmTilePosition) =>
      tileKeys.has(positionKey(tile)),
    )
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const isTile = row % 2 === 1 && col % 2 === 1
    const isPost = row % 2 === 0 && col % 2 === 0
    const isFenceH = row % 2 === 0 && col % 2 === 1
    const isFenceV = row % 2 === 1 && col % 2 === 0
    const tileRow = isTile ? bounds.minRow + (row - 1) / 2 : undefined
    const tileCol = isTile ? bounds.minCol + (col - 1) / 2 : undefined
    const boundaryRow = bounds.minRow + row / 2
    const boundaryCol = bounds.minCol + col / 2
    const fenceId = isFenceH
      ? `H-${boundaryRow}-${bounds.minCol + (col - 1) / 2}`
      : isFenceV
        ? `V-${bounds.minRow + (row - 1) / 2}-${boundaryCol}`
        : undefined
    const type =
      isTile
        ? tileKeys.has(positionKey({ row: tileRow!, col: tileCol! })) ? 'tile' : 'void'
        : isFenceH || isFenceV
          ? fenceId && hasAdjacentTileForEdge(fenceId)
            ? isFenceH ? 'fence-h' : 'fence-v'
            : 'void'
          : isPost && hasAdjacentTileForPost(boundaryRow, boundaryCol)
            ? 'post'
            : 'void'
    cells.push({
      key: `${row}-${col}`,
      type,
      tileRow,
      tileCol,
      fenceId,
      postId: type === 'post' ? `${boundaryRow}:${boundaryCol}` : undefined,
    })
  }
  return { cells, columns: cols }
}

const buildPastureTiles = (displayPlayer: PlayerState | null | undefined) => {
  const map = new Map<string, FarmBoardProjectionPastureTile>()
  ;(displayPlayer?.pastures ?? []).forEach((pasture) => {
    if (!pasture.tiles || pasture.tiles.length === 0) return
    let corner = pasture.tiles[0]
    pasture.tiles.forEach((tile) => {
      if (tile.row > corner.row || (tile.row === corner.row && tile.col > corner.col)) corner = tile
    })
    const cornerKey = positionKey(corner)
    pasture.tiles.forEach((tile) => {
      map.set(positionKey(tile), { pastureId: pasture.id, isCorner: positionKey(tile) === cornerKey })
    })
  })
  return map
}

const buildPastureCapacityMap = (
  displayPlayer: PlayerState | null | undefined,
  pastureCapacities: Record<string, Record<string, number>>,
) => {
  const map = new Map<string, number>()
  ;(displayPlayer?.pastures ?? []).forEach((pasture) => {
    if (pasture.tiles.length > 0) {
      map.set(pasture.id, pastureCapacities[displayPlayer?.id ?? '']?.[pasture.id] ?? 0)
    }
  })
  return map
}

const roomNeighborKeys = (key: string) => {
  const tile = parsePositionKey(key)
  if (!tile) return []
  return [
    `${tile.row - 1}-${tile.col}`,
    `${tile.row + 1}-${tile.col}`,
    `${tile.row}-${tile.col - 1}`,
    `${tile.row}-${tile.col + 1}`,
  ]
}

const getCurrentlySelectableRoomKeys = (
  baseTiles: FarmTilePosition[],
  existingRoomKeys: Set<string>,
  pendingRoomKeys: Set<string>,
  farm: Pick<PlayerState, 'canals'>,
): Set<string> => {
  const anchors = new Set([...existingRoomKeys, ...pendingRoomKeys])
  return new Set(
    baseTiles
      .filter((tile) => {
        const key = positionKey(tile)
        if (pendingRoomKeys.has(key)) return true
        const rooms = roomNeighborKeys(key).filter((neighbor) => anchors.has(neighbor))
        return rooms.length > 0 && !rooms.some((room) => hasCanalBetween(farm, tile, parsePositionKey(room)!))
      })
      .map((tile) => positionKey(tile)),
  )
}

const isOffBoardSowTile = (tile: FarmTilePosition) =>
  tile.row < 0 || tile.row > 2 || tile.col < 0 || tile.col > 4

const buildSowSelectionDisplay = (
  farmInteraction: InteractionFarmSelection | null | undefined,
) => {
  const sowSelectableMap = new Map<string, PendingSowCrop[]>()
  const extraSowTargets: ExtraSowTarget[] = []
  if (farmInteraction?.farmType !== 'sow') return { sowSelectableMap, extraSowTargets }
  farmInteraction.selectableFields.forEach((entry) => {
    const key = positionKey(entry.tile)
    if (isOffBoardSowTile(entry.tile)) {
      extraSowTargets.push({
        key,
        tile: entry.tile,
        allowedCrops: entry.allowedCrops,
        sourceCard: entry.sourceCard,
        groupKey: entry.groupKey,
      })
      return
    }
    sowSelectableMap.set(key, entry.allowedCrops)
  })
  return { sowSelectableMap, extraSowTargets }
}

const buildFarmTerrainMap = (
  displayPlayer: PlayerState | null | undefined,
): Map<string, NonNullable<PlayerState['farmTerrain']>[number]> =>
  new Map((displayPlayer?.farmTerrain ?? []).map((tile) => [positionKey(tile), tile]))

const attachTileRenderState = (
  farmCells: FarmBoardProjectionCell[],
  {
    terrainMap,
    roomPositions,
    fieldMap,
    farmyardCropMap,
    stablePositions,
    pendingRoomSet,
    pendingStableSet,
    roomSelectableSet,
    stableSelectableSet,
    positionSelectableSet,
    sowSelectableMap,
    lockedTileKeys,
    farmTerrainMarkerMap,
    farmInteraction,
    treeWoodByTile,
    millByTile,
  }: {
    terrainMap: Map<string, NonNullable<PlayerState['farmTerrain']>[number]>
    roomPositions: Set<string>
    fieldMap: Map<string, FarmBoardProjectionFieldInfo>
    farmyardCropMap: Map<string, FarmBoardProjectionFieldInfo>
    stablePositions: Set<string>
    pendingRoomSet: Set<string>
    pendingStableSet: Set<string>
    roomSelectableSet: Set<string>
    stableSelectableSet: Set<string>
    positionSelectableSet: Set<string>
    sowSelectableMap: Map<string, PendingSowCrop[]>
    lockedTileKeys: Set<string>
    farmTerrainMarkerMap: Map<string, FarmBoardProjectionTerrainMarker[]>
    farmInteraction: InteractionFarmSelection | null | undefined
    treeWoodByTile: Map<string, number>
    millByTile: Map<string, FarmBoardProjectionMill>
  },
): FarmBoardProjectionCell[] => {
  const maxStableSelections =
    farmInteraction?.farmType === 'stable' ? farmInteraction.maxSelections : 0
  const maxStableReached =
    maxStableSelections > 0 && pendingStableSet.size >= maxStableSelections
  return farmCells.map((cell) => {
    if (cell.type !== 'tile' || cell.tileRow === undefined || cell.tileCol === undefined) return cell
    const tileKey = positionKey({ row: cell.tileRow, col: cell.tileCol })
    const isPendingStable = pendingStableSet.has(tileKey)
    const treeWood = treeWoodByTile.get(tileKey)
    const mill = millByTile.get(tileKey)
    return {
      ...cell,
      tileKey,
      isRoom: roomPositions.has(tileKey),
      isField: fieldMap.has(tileKey),
      isStable: stablePositions.has(tileKey),
      fieldInfo: fieldMap.get(tileKey) ?? farmyardCropMap.get(tileKey),
      terrain: terrainMap.get(tileKey),
      terrainMarkers: farmTerrainMarkerMap.get(tileKey) ?? [],
      isPendingRoom: pendingRoomSet.has(tileKey),
      isPendingStable,
      isRoomSelectable: roomSelectableSet.has(tileKey),
      isStableSelectable:
        stableSelectableSet.has(tileKey) && (!maxStableReached || isPendingStable),
      isPositionSelectable: positionSelectableSet.has(tileKey),
      sowSelectableCrops: sowSelectableMap.get(tileKey) ?? [],
      isLocked: lockedTileKeys.has(tileKey) && !treeWood && !mill,
      treeWood,
      mill,
    }
  })
}

const buildHouseDisplayMap = (
  displayPlayer: (PlayerState & { roomAnimalZones?: InteractionAnimalReorgZone[] }) | null | undefined,
  animalReorg: AnimalReorgState | null | undefined,
): Map<string, FarmBoardProjectionAnimalDisplay> => {
  const zones = animalReorg?.zones ?? displayPlayer?.roomAnimalZones ?? []
  return new Map(zones.filter(zone => zone.zoneType === 'house' && zone.farmPosition).map(zone => [
    positionKey(zone.farmPosition!), { animalType: zone.animalType, animalCount: zone.animalCount },
  ]))
}

const buildReorgRemaining = (
  state: GameState | null | undefined,
  pendingAnimalReorg: PendingAnimalReorg | null | undefined,
  animalReorg: AnimalReorgState | null | undefined,
) => {
  if (!state) return null
  const playerIndex = pendingAnimalReorg?.playerIndex ?? state.currentPlayerIndex
  const player = state.players[playerIndex]
  if (!player) return null
  const available = computeReorgAvailableAnimals(player)
  const totals = animalReorg?.zones.reduce((acc, zone) => {
    addAnimalCounts(acc, zoneAnimalCounts(zone))
    return acc
  }, emptyAnimalTotals()) ?? emptyAnimalTotals()
  return ALL_ANIMAL_KEYS.reduce((acc, animal) => {
    acc[animal] = Math.max(0, available[animal] - totals[animal])
    return acc
  }, emptyAnimalTotals())
}

const playerDisplay = (locale: Locale, player: PlayerState, playerIndex: number): ActionBoardPlayerDisplay => ({
  id: player.id,
  name: getPlayerDisplayName(locale, player.name, playerIndex, player.nameIsDefault),
  color: player.color,
})

export const buildActionBoardProjection = ({
  locale,
  players,
  baseActions,
  roundSlots,
  currentRound,
}: ActionBoardProjectionInput): ActionBoardProjection => {
  const actionSpaceReservations = new Map<string, ActionSpaceReservationDisplay[]>()
  const actionSpaceAttachments = new Map<string, ActionSpaceAttachmentDisplay[]>()
  const boardMarkers: BoardMarkerDisplay[] = []

  for (const player of players) {
    const owner = playerDisplay(locale, player, players.indexOf(player))
    for (const [sourceCardId, facts] of Object.entries(cardPresentation(player))) {
      const reservedSpaces = facts.reservedActionSpaces
      if (reservedSpaces) {
        for (const spaceId of reservedSpaces) {
          if (typeof spaceId === 'string') {
            const reservations = actionSpaceReservations.get(spaceId) ?? []
            reservations.push({ ...owner, sourceCardId })
            actionSpaceReservations.set(spaceId, reservations)
          }
        }
      }

      for (const marker of facts.boardMarkers ?? []) boardMarkers.push({ ...owner, ...marker, sourceCardId })

      const attachments = facts.actionSpaceAttachments ?? []
      for (const attachment of attachments) {
        if (!attachment || typeof attachment.spaceId !== 'string') continue
        for (const [resource, amount] of Object.entries(attachment.resources ?? {})) {
          if (typeof amount !== 'number' || amount <= 0) continue
          const items = actionSpaceAttachments.get(attachment.spaceId) ?? []
          items.push({ ...owner, resource: resource as keyof FutureMeepleResourceMap, amount })
          actionSpaceAttachments.set(attachment.spaceId, items)
        }
      }
    }
  }

  const boardActionSpaces = [
    ...baseActions,
    ...roundSlots.map((slot) => slot.action).filter((action): action is ActionSpace => !!action),
  ]
  const actionById = new Map(boardActionSpaces.map((action) => [action.id, action]))
  const roundActionOrder = Array.from({ length: 14 }, (_, index) =>
    roundSlots.find((slot) => slot.round === index + 1)?.action?.id ?? null,
  )
  const leftActionNames = new Map<string, string>()

  for (const action of boardActionSpaces) {
    const leftActionId = getLeftBoardActionSpaceId({
      players,
      round: currentRound,
      roundActionOrder,
      actionSpaces: boardActionSpaces,
    }, action.id)
    const leftAction = leftActionId ? actionById.get(leftActionId) : undefined
    if (leftAction) leftActionNames.set(action.id, translateCardText(locale, leftAction.nameKey))
  }

  return {
    actionSpaceReservations,
    actionSpaceAttachments,
    boardMarkers,
    leftActionNames,
  }
}

export const infirmaryWorkerCount = (state: Pick<GameState, 'enableFarmersOfTheMoor' | 'actionSpaces'>, playerId: string) =>
  state.enableFarmersOfTheMoor
    ? state.actionSpaces
      .find((space) => space.id === 'moor-infirmary')
      ?.takenBy.filter((worker) => worker.playerId === playerId).length ?? 0
    : undefined

export const buildFarmBoardProjection = ({
  displayPlayer,
  interaction,
  farmInteraction,
  selectionInteraction,
  players = [],
  state,
  pastureCapacities = {},
  animalReorg,
  pendingAnimalReorg,
  pendingRoomTiles = [],
  pendingStableTiles = [],
  pendingSpecialStable = null,
  extraPositionSelectableSet,
  farmChoiceTargets = [],
}: FarmBoardProjectionInput): FarmBoardProjection => {
  const roomPositions = new Set(
    (displayPlayer?.roomTiles ?? []).map((pos: FarmTilePosition) => positionKey(pos)),
  )
  const fieldMap = new Map<string, FarmBoardProjectionFieldInfo>()
  ;(displayPlayer?.fields ?? []).forEach((field) => {
    fieldMap.set(positionKey({ row: field.row, col: field.col }), { stacks: field.stacks, food: field.food })
  })
  const farmyardCropMap = new Map<string, FarmBoardProjectionFieldInfo>()
  if (displayPlayer) {
    Object.values(cardPresentation(displayPlayer)).forEach((facts) => {
      (facts.farmyardCrops ?? []).forEach(({ row, col, stacks, food }) => {
        farmyardCropMap.set(positionKey({ row, col }), { stacks, food })
      })
    })
    ;(displayPlayer.farmyardSpaceStates ?? []).forEach((space) => {
      if (space.kind === 'non-field-crop-space' && space.crop && space.crop.remaining > 0) {
        farmyardCropMap.set(space.spaceKey, { stacks: [space.crop] })
      }
    })
  }
  const stablePositions = new Set(
    (displayPlayer?.stableTiles ?? []).map((pos: FarmTilePosition) => positionKey(pos)),
  )
  const pendingRoomSet = new Set(pendingRoomTiles.map((tile) => positionKey(tile)))
  const pendingStableSet = new Set(pendingStableTiles.map((tile) => positionKey(tile)))
  const roomSelectableSet = farmInteraction?.farmType === 'room'
    ? getCurrentlySelectableRoomKeys(farmInteraction.selectableTiles, roomPositions, pendingRoomSet, displayPlayer ?? {})
    : new Set<string>()
  const stableSelectableSet = new Set(
    farmInteraction?.farmType === 'stable'
      ? farmInteraction.selectableTiles.map((tile) => positionKey(tile))
      : [],
  )
  const specialStableSelectableSet = new Set(
    farmInteraction?.farmType === 'stable'
      ? (farmInteraction.specialStablePositions ?? []).map((tile) => positionKey(tile))
      : [],
  )
  const pendingSpecialStableKey = pendingSpecialStable ? positionKey(pendingSpecialStable) : null
  const builtSpecialStableKeys = new Set(
    ((displayPlayer as DisplayPlayerWithSpecialStables | null | undefined)?.specialStables ?? [])
      .map((entry) => positionKey(entry.position)),
  )
  const positionSelectableSet = new Set([
    ...(selectionInteraction?.kind === 'farm-position'
      ? selectionInteraction.selectablePositions.map((tile) => positionKey(tile))
      : []),
    ...(extraPositionSelectableSet ?? []),
    ...farmChoiceTargets.filter((target) => target.playerId === displayPlayer?.id).flatMap((target) => target.positions.map(positionKey)),
  ])
  const { sowSelectableMap, extraSowTargets } = buildSowSelectionDisplay(farmInteraction)
  const existingFenceSet = new Set((displayPlayer?.fenceSegments ?? []).map((segment) => segment.edge))
  const fenceSelectableSet = new Set(
    farmInteraction?.farmType === 'fence'
      ? farmInteraction.selectableEdges
      : [],
  )
  const isAskedFarm = interaction.stateId === 'wait' && players[interaction.playerIndex]?.id === displayPlayer?.id
  const removedCanals = new Set(isAskedFarm && farmInteraction?.farmType === 'canal' ? farmInteraction.removedEdges : undefined)
  if (isAskedFarm && farmInteraction?.farmType === 'fence' && farmInteraction.purchasePreview) {
    for (const edge of fenceSelectableSet) existingFenceSet.delete(edge)
  }
  const waterways = new Map<string, 'river' | 'canal'>(displayPlayer?.canals === undefined ? [] : [
    ...riverEdgeIds.map((edge) => [edge, 'river'] as const),
    ...displayPlayer.canals.filter((edge) => !removedCanals.has(edge)).map((edge) => [edge, 'canal'] as const),
  ])
  const pastureTiles = buildPastureTiles(displayPlayer)
  const pastureDisplayMap = buildPastureDisplayMap(displayPlayer, animalReorg)
  const pastureCapacityMap = buildPastureCapacityMap(displayPlayer, pastureCapacities)
  const houseDisplayMap = buildHouseDisplayMap(displayPlayer, animalReorg)
  const stableDisplayMap = buildStableDisplayMap(displayPlayer, animalReorg)
  const cardDisplayMap = buildCardDisplayMap(displayPlayer, animalReorg)
  const farmCardDisplayMap = buildFarmCardDisplayMap(displayPlayer, animalReorg)
  const borrowedPlayedCardDisplays = buildBorrowedPlayedCardDisplays(state, displayPlayer, animalReorg)
  const reorgRemaining = buildReorgRemaining(state, pendingAnimalReorg, animalReorg)
  const lockedTileKeys = new Set(displayPlayer?.lockedFarmTileKeys ?? [])
  const publicCardMarkers = displayPlayer ? Object.entries(cardPresentation(displayPlayer)).flatMap(([cardId, facts]) =>
    (facts.publicCardMarkers ?? []).map((marker) => ({ ...marker, cardId })),
  ) : []
  const farmTerrainMarkerMap = buildFarmTerrainMarkerMap(displayPlayer)
  const terrainMap = buildFarmTerrainMap(displayPlayer)
  const parentCardDisplays = buildParentCardDisplays(displayPlayer)
  const activeSelection = isAskedFarm ? selectionInteraction : null
  const playedCardDisplays = buildPlayedCardDisplays(displayPlayer, activeSelection, farmChoiceTargets)
  const cardFieldTargets = buildCardFieldTargets(displayPlayer, activeSelection, farmChoiceTargets)
  if (!displayPlayer) {
    return {
      farmCells: [],
      farmGridColumns: 11,
      roomPositions,
      fieldMap,
      stablePositions,
      pendingRoomSet,
      pendingStableSet,
      roomSelectableSet,
      stableSelectableSet,
      specialStableSelectableSet,
      pendingSpecialStableKey,
      builtSpecialStableKeys,
      positionSelectableSet,
      sowSelectableMap,
      extraSowTargets,
      cardFieldTargets,
      existingFenceSet,
      fenceSelectableSet,
      waterways,
      pastureTiles,
      pastureDisplayMap,
      pastureCapacityMap,
      houseDisplayMap,
      stableDisplayMap,
      cardDisplayMap,
      farmCardDisplayMap,
      borrowedPlayedCardDisplays,
      reorgRemaining,
      lockedTileKeys,
      publicCardMarkers,
      farmTerrainMarkerMap,
      parentCardDisplays,
      playedCardDisplays,
    }
  }
  const farmGrid = buildFarmCells(displayPlayer, interaction, selectionInteraction, players)
  const farmCells = attachTileRenderState(farmGrid.cells, {
    terrainMap,
    roomPositions,
    fieldMap,
    farmyardCropMap,
    stablePositions,
    pendingRoomSet,
    pendingStableSet,
    roomSelectableSet,
    stableSelectableSet,
    positionSelectableSet,
    sowSelectableMap,
    lockedTileKeys,
    farmTerrainMarkerMap,
    farmInteraction,
    treeWoodByTile: new Map((displayPlayer.fruitTrees ?? []).map(tree => [positionKey(tree), tree.wood])),
    millByTile: new Map((displayPlayer.mills ?? []).map(mill => [positionKey(mill), {
      cardId: mill.cardId,
      level: getMillLevel(displayPlayer, mill.cardId),
      goods: Object.entries(cardPresentation(displayPlayer)[mill.cardId]?.counters ?? {}).filter(([, amount]) => amount > 0),
    }])),
  })
  return {
    farmCells,
    farmGridColumns: farmGrid.columns,
    roomPositions,
    fieldMap,
    stablePositions,
    pendingRoomSet,
    pendingStableSet,
    roomSelectableSet,
    stableSelectableSet,
    specialStableSelectableSet,
    pendingSpecialStableKey,
    builtSpecialStableKeys,
    positionSelectableSet,
    sowSelectableMap,
    extraSowTargets,
    cardFieldTargets,
    existingFenceSet,
    fenceSelectableSet,
    waterways,
    pastureTiles,
    pastureDisplayMap,
    pastureCapacityMap,
    houseDisplayMap,
    stableDisplayMap,
    cardDisplayMap,
    farmCardDisplayMap,
    borrowedPlayedCardDisplays,
    reorgRemaining,
    lockedTileKeys,
    publicCardMarkers,
    farmTerrainMarkerMap,
    parentCardDisplays,
    playedCardDisplays,
  }
}
