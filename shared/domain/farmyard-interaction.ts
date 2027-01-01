import type { FieldCrop } from '../contract/field-crops'
import type {
  ExactCost,
  FarmTilePosition,
  InteractionFarmSelection,
  InteractionSelection,
  PlayerState,
  Resource,
} from '../contract/types.ts'
import { PaymentSolver } from '../actions/payment'
import { collectLockedFarmTileKeys, computeExtraSowableFields } from '../cards/card-effects.ts'
import { readCardExtraData } from '../cards/helpers/card-state.ts'
import { getLogicalFields } from '../cards/helpers/card-field'
import { getOrdinaryFieldCrops, withCropsSownLikeVegetable } from '../cards/card-rule-contributions'
import { getCanalEdgesInReach, hasCanalBetween, hasWaterForSowing } from './canals.ts'
import { canSowFieldTile } from './field-tiles'
import { getFarmyardTilePositions, positionKey } from './farm.ts'
import {
  getAllEdgeIds,
  isBorrowedFenceSourcePolicy,
  normalizePlayerFarm,
  validatePlowSelection,
  type FenceSourcePolicy,
  type SowSelection,
} from './farmyard.ts'
import { getOrdinaryStableCount } from './stables.ts'
import { getPastureSize } from './pasture'
import { buildFarmPositionSelectionRequest } from './farm-position-selection.ts'

const STABLE_WOOD_COST = 2

const roomNeighbors = (tile: FarmTilePosition) => [
  { row: tile.row - 1, col: tile.col },
  { row: tile.row + 1, col: tile.col },
  { row: tile.row, col: tile.col - 1 },
  { row: tile.row, col: tile.col + 1 },
]

const getReachableRoomTiles = (
  player: PlayerState,
  candidateTiles: FarmTilePosition[],
  maxSelections: number,
) => {
  if (maxSelections <= 0) return []
  const candidateByKey = new Map(
    candidateTiles.map((tile) => [positionKey(tile), tile] as const),
  )
  let frontier = [...player.roomTiles]

  for (let depth = 0; depth < maxSelections; depth += 1) {
    const nextFrontier: FarmTilePosition[] = []
    frontier.forEach((tile) => {
      roomNeighbors(tile).forEach((neighbor) => {
        const key = positionKey(neighbor)
        const candidate = candidateByKey.get(key)
        if (!candidate || hasCanalBetween(player, tile, neighbor)) return
        candidateByKey.delete(key)
        nextFrontier.push(candidate)
      })
    })
    if (candidateByKey.size === 0) return candidateTiles
    frontier = nextFrontier
    if (frontier.length === 0) break
  }

  return candidateTiles.filter((tile) => !candidateByKey.has(positionKey(tile)))
}

export const readAllowedFarmTileKeys = (
  actionContext?: Record<string, unknown>,
): ReadonlySet<string> | undefined => {
  const allowedTiles = actionContext?.allowedTiles
  if (!Array.isArray(allowedTiles)) return undefined
  return new Set(allowedTiles.flatMap((tile: unknown) => {
    const { row, col } = (tile ?? {}) as Partial<FarmTilePosition>
    return typeof row === 'number' && typeof col === 'number' ? [positionKey({ row, col })] : []
  }))
}

export const areFarmTilesAllowed = (
  tiles: readonly FarmTilePosition[],
  actionContext?: Record<string, unknown>,
): boolean => {
  const allowedKeys = readAllowedFarmTileKeys(actionContext)
  return !allowedKeys || tiles.every((tile) => allowedKeys.has(positionKey(tile)))
}

export const buildRoomFarmInteraction = (
  player: PlayerState,
  max: number,
  allowedKeys?: ReadonlySet<string>,
): Extract<InteractionFarmSelection, { farmType: 'room' }> => {
  const normalized = normalizePlayerFarm(player)
  const occupied = new Set(normalized.roomTiles.map(positionKey))
  normalized.farmTerrain?.forEach((tile) => occupied.add(positionKey(tile)))
  normalized.fields.forEach((field) => occupied.add(positionKey(field)))
  normalized.stableTiles.forEach((tile) => occupied.add(positionKey(tile)))
  normalized.pastures
    .flatMap((pasture) => pasture.tiles)
    .forEach((tile) => occupied.add(positionKey(tile)))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const selectableTiles = getFarmyardTilePositions(normalized).filter((tile) => {
    const key = positionKey(tile)
    return !occupied.has(key) && !lockedKeys.has(key) && (!allowedKeys || allowedKeys.has(key))
      && !normalized.roomTiles.some((room) => hasCanalBetween(normalized, room, tile))
  })
  const maxSelections = Math.min(
    selectableTiles.length,
    max,
  )
  const reachableTiles = getReachableRoomTiles(
    normalized,
    selectableTiles,
    maxSelections,
  )
  return {
    farmType: 'room',
    selectableTiles: reachableTiles,
    maxSelections: Math.min(reachableTiles.length, Math.max(0, maxSelections)),
  }
}

export const buildStableFarmInteraction = (
  player: PlayerState,
  costOverride?: Partial<Resource>,
  options?: {
    zoneFilter?: 'pasture-1'
    max?: number
    exactCost?: ExactCost
    allowedKeys?: ReadonlySet<string>
  },
): InteractionFarmSelection => {
  const normalized = normalizePlayerFarm(player)
  const occupied = new Set(normalized.roomTiles.map(positionKey))
  normalized.farmTerrain?.forEach((tile) => occupied.add(positionKey(tile)))
  normalized.fields.forEach((field) => occupied.add(positionKey(field)))
  normalized.stableTiles.forEach((tile) => occupied.add(positionKey(tile)))
  const lockedKeys = collectLockedFarmTileKeys(player)
  const allowedKeys = options?.allowedKeys
  let selectableTiles = getFarmyardTilePositions(normalized).filter((tile) => {
    const key = positionKey(tile)
    return !occupied.has(key) && !lockedKeys.has(key) && (!allowedKeys || allowedKeys.has(key))
  })
  if (options?.zoneFilter === 'pasture-1') {
    const oneSizePastureCells = new Set<string>()
    for (const pasture of player.pastures) {
      if (getPastureSize(pasture) === 1) {
        for (const cell of pasture.tiles ?? []) {
          oneSizePastureCells.add(positionKey(cell))
        }
      }
    }
    selectableTiles = selectableTiles.filter((tile) =>
      oneSizePastureCells.has(positionKey(tile)),
    )
  }
  const structuralMax = Math.min(
    selectableTiles.length,
    Math.max(0, 4 - getOrdinaryStableCount(player)),
    options?.max ?? Number.POSITIVE_INFINITY,
  )
  const unitCost = PaymentSolver.resolveUnitCostWithDelta(
    { wood: STABLE_WOOD_COST },
    options?.exactCost,
    costOverride,
    1,
  )
  let resourceMax = 0
  for (let count = 1; count <= structuralMax; count += 1) {
    const totalCost = PaymentSolver.resolveUnitCostWithDelta(
      { wood: STABLE_WOOD_COST },
      options?.exactCost,
      costOverride,
      count,
    )
    if (
      !unitCost ||
      !totalCost ||
      !PaymentSolver.canAffordTypedFlatCost(player, { unitFee: unitCost, nb: count }, 'stables')
    ) break
    resourceMax = count
  }
  return {
    farmType: 'stable',
    selectableTiles,
    maxSelections: resourceMax,
  }
}

export const buildPlowFarmInteraction = (
  player: PlayerState,
  costOverride?: Partial<Resource>,
  exactCost?: ExactCost,
): InteractionFarmSelection => {
  const normalized = normalizePlayerFarm(player)
  const payableCost = PaymentSolver.resolveUnitCostWithDelta({}, exactCost, costOverride, 1)
  const canAffordPlow =
    payableCost !== null &&
    PaymentSolver.canAffordTypedFlatCost(normalized as PlayerState, payableCost, 'plow')
  const lockedKeys = collectLockedFarmTileKeys(player)
  const selectableTiles = canAffordPlow
    ? getFarmyardTilePositions(normalized).filter(
        (tile) => validatePlowSelection(normalized, tile, lockedKeys).ok,
      )
    : []
  return { farmType: 'plow', selectableTiles }
}

const getExcludedFieldKeys = (actionContext?: Record<string, unknown>) =>
  new Set(
    Array.isArray(actionContext?.excludedFields)
      ? actionContext.excludedFields.flatMap((field) => {
          const row = Number((field as { row?: unknown }).row)
          const col = Number((field as { col?: unknown }).col)
          if (!Number.isFinite(row) || !Number.isFinite(col)) return []
          return [positionKey({ row, col })]
        })
      : [],
  )

export const getAllowedSelectedFieldKeys = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
) =>
  actionContext?.allowedFields === 'fromSelectedFields' &&
  typeof actionContext?.sourceCard === 'string'
    ? new Set(
        readCardExtraData<string[]>(
          player,
          actionContext.sourceCard as string,
          'selectedPositions',
        ) ?? [],
      )
    : null

export const getPermittedExtraSowableFields = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
) => {
  const excludedKeys = getExcludedFieldKeys(actionContext)
  const allowedKeys = getAllowedSelectedFieldKeys(player, actionContext)
  const cardFieldSlots = actionContext?.fieldsOnly === true
    ? new Set(getLogicalFields(player).flatMap(field => field.kind === 'card'
      ? field.slots.map(slot => positionKey(slot.tile)) : []))
    : undefined
  return computeExtraSowableFields(player).map((extra) => ({
    ...extra, allowedCrops: withCropsSownLikeVegetable(player, extra.allowedCrops),
  })).filter((extra) => {
    const key = positionKey(extra.tile)
    if (excludedKeys.has(key)) return false
    if (allowedKeys && !allowedKeys.has(key)) return false
    if (cardFieldSlots && extra.isField !== true && !cardFieldSlots.has(key)) return false
    return extra.isField !== true || hasWaterForSowing(player, extra.tile)
  })
}

export const permittedSowCrops = (
  usual: readonly SowSelection['crop'][],
  actionContext?: Record<string, unknown>,
): SowSelection['crop'][] => usual.filter(crop =>
  (actionContext?.cropType === undefined || actionContext.cropType === crop)
  && (!Array.isArray(actionContext?.allowedCrops) || actionContext.allowedCrops.includes(crop)),
)

export const buildSowFarmInteraction = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): InteractionFarmSelection => {
  const normalized = normalizePlayerFarm(player)
  const excludedKeys = getExcludedFieldKeys(actionContext)
  const allowedKeys = getAllowedSelectedFieldKeys(player, actionContext)
  const normalAllowed = permittedSowCrops(getOrdinaryFieldCrops(player), actionContext)

  const selectableFields: {
    tile: FarmTilePosition
    allowedCrops: FieldCrop[]
    sourceCard?: string
    groupKey?: string
  }[] = normalized.fields.flatMap((field) => {
    if (field.stacks.length !== 0 || !canSowFieldTile(normalized as PlayerState, field)) return []
    const key = positionKey({ row: field.row, col: field.col })
    if (excludedKeys.has(key)) return []
    if (allowedKeys && !allowedKeys.has(key)) return []
    const allowedCrops = normalAllowed.filter((crop) => (normalized.resources[crop] ?? 0) > 0)
    if (allowedCrops.length === 0) return []
    return [{ tile: { row: field.row, col: field.col }, allowedCrops }]
  })
  const extraFields = getPermittedExtraSowableFields(player, actionContext)
  for (const extra of extraFields) {
    const filteredCrops = permittedSowCrops(extra.allowedCrops, actionContext).filter((crop) => {
      if ((normalized.resources[crop] ?? 0) <= 0) return false
      return true
    })
    if (filteredCrops.length === 0) continue
    const listed = selectableFields.find((field) => positionKey(field.tile) === positionKey(extra.tile))
    if (listed) {
      listed.allowedCrops = [...new Set([...listed.allowedCrops, ...filteredCrops])]
      continue
    }
    selectableFields.push({
      tile: extra.tile,
      allowedCrops: filteredCrops,
      sourceCard: extra.sourceCard,
      groupKey: extra.groupKey,
    })
  }

  const rawMaxSelections =
    typeof actionContext?.maxSelections === 'number'
      ? Math.max(0, Math.floor(actionContext.maxSelections))
      : undefined
  const maxSelections =
    rawMaxSelections === undefined
      ? undefined
      : Math.min(rawMaxSelections, selectableFields.length)
  const minSelections =
    typeof actionContext?.minSelections === 'number'
      ? Math.max(0, Math.floor(actionContext.minSelections))
      : undefined
  const maxSeedSelections = typeof actionContext?.maxSeedSelections === 'number'
    ? Math.max(0, Math.floor(actionContext.maxSeedSelections))
    : undefined
  return { farmType: 'sow', selectableFields: maxSeedSelections === 0 ? [] : selectableFields, minSelections, maxSelections, maxSeedSelections }
}

export const buildFarmPositionSelectionInteraction = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): InteractionSelection => {
  const request = buildFarmPositionSelectionRequest(player, actionContext)
  return {
    kind: 'farm-position',
    selectablePositions: request.selectablePositions,
    maxSelections: request.maxSelections ?? 1,
    minSelections: request.minSelections,
    ...(request.allowedSelectionCounts ? { allowedSelectionCounts: request.allowedSelectionCounts } : {}),
    ...(request.validPositionGroups ? { validPositionGroups: request.validPositionGroups } : {}),
  }
}

export const buildFenceFarmInteraction = (
  player: PlayerState,
  actionContext?: Record<string, unknown>,
): Extract<InteractionFarmSelection, { farmType: 'fence' }> => {
  const normalized = normalizePlayerFarm(player)
  const existing = new Set((normalized.fenceSegments ?? []).map((s) => s.edge))
  const selectableEdges = getAllEdgeIds(normalized).filter(
    (edgeId) => !existing.has(edgeId),
  )
  const fencePolicy =
    typeof actionContext?.fencePolicy === 'object' && actionContext.fencePolicy !== null
      ? actionContext.fencePolicy as { sourcePolicy?: unknown }
      : undefined
  const sourcePolicy = fencePolicy?.sourcePolicy as FenceSourcePolicy | undefined
  const fenceSource = isBorrowedFenceSourcePolicy(sourcePolicy)
    ? { kind: 'borrowed' as const, donorCaps: sourcePolicy.donorCaps }
    : undefined
  return {
    farmType: 'fence',
    selectableEdges,
    ...(fenceSource ? { fenceSource } : {}),
  }
}

export const buildCanalFarmInteraction = (
  player: PlayerState,
  maxSelections: number,
): Extract<InteractionFarmSelection, { farmType: 'canal' }> => {
  const selectableEdges = getCanalEdgesInReach(normalizePlayerFarm(player), maxSelections)
  return { farmType: 'canal', selectableEdges, maxSelections: Math.min(maxSelections, selectableEdges.length) }
}

export type FarmSelectKind =
  | 'plow'
  | 'sow'
  | 'fence'
  | 'room'
  | 'stable'
  | 'farm-position'

export type SelectableTilesOpts = {
  costOverride?: Partial<Resource>
  exactCost?: ExactCost
  actionContext?: Record<string, unknown>
  zoneFilter?: 'pasture-1'
  max?: number
}

export class FarmInteraction {
  private readonly player: PlayerState

  constructor(player: PlayerState) {
    this.player = player
  }

  singleRoomTiles(selectableTiles: FarmTilePosition[]): FarmTilePosition[] {
    return getReachableRoomTiles(normalizePlayerFarm(this.player), selectableTiles, 1)
  }

  selectableTiles(
    kind: 'room',
    opts?: SelectableTilesOpts,
  ): Extract<InteractionFarmSelection, { farmType: 'room' }>
  selectableTiles(
    kind: 'plow' | 'sow' | 'fence' | 'room' | 'stable',
    opts?: SelectableTilesOpts,
  ): InteractionFarmSelection
  selectableTiles(
    kind: 'farm-position',
    opts?: SelectableTilesOpts,
  ): InteractionSelection
  selectableTiles(
    kind: FarmSelectKind,
    opts?: SelectableTilesOpts,
  ): InteractionFarmSelection | InteractionSelection {
    const ctx = opts?.actionContext
    const cost = opts?.costOverride
    switch (kind) {
      case 'plow':
        return buildPlowFarmInteraction(this.player, cost, opts?.exactCost)
      case 'sow':
        return buildSowFarmInteraction(this.player, ctx)
      case 'fence':
        return buildFenceFarmInteraction(this.player, ctx)
      case 'room':
        return buildRoomFarmInteraction(
          this.player,
          opts?.max ?? 0,
          readAllowedFarmTileKeys(ctx),
        )
      case 'stable':
        return buildStableFarmInteraction(this.player, cost, {
          zoneFilter: opts?.zoneFilter,
          max: opts?.max,
          exactCost: opts?.exactCost,
          allowedKeys: readAllowedFarmTileKeys(ctx),
        })
      case 'farm-position':
        return buildFarmPositionSelectionInteraction(this.player, ctx)
    }
  }

  permittedExtraSowableFields(actionContext?: Record<string, unknown>) {
    return getPermittedExtraSowableFields(this.player, actionContext)
  }
}
