import { useCallback, useEffect, useMemo } from 'react'
import { FIELD_CROPS, type FieldCrop } from '../../shared/contract/field-crops'
import type {
  FarmTilePosition,
  InteractionFarmSelection,
  InteractionSelection,
  PlayerState,
} from '../../shared/contract/types'
import type { Locale } from '../../shared/i18n'
import { t } from '../../shared/i18n'
import { getNextCanalEdges, type CanalFarm } from '../../shared/domain/canals'
import { isFarmyardBorderEdge, positionKey } from '../../shared/domain/farm'
import { getNextConnectedPositions, parsePositionKey } from '../../shared/domain/farmyard-geometry'
import type { PendingSowCrop } from '../types/ui'
import { keepConnectedKeys, useFarmSelection } from '../hooks/useFarmSelection'
import { getPlayerDisplayName } from '../utils/player-name'
import { farmCommitErrorMessageKey, type FarmCommitType } from './game-container-helpers'
import type { InteractionPresentationPlan, InteractionSubmitDraft } from './interaction-presentation'

type FenceSubmitError = {
  code: string
  edges: string[]
  newEdges: string[]
}

const fenceErrorKeys: Readonly<Record<string, string>> = {
  INVALID_EDGE: 'ui.fenceErrorInvalidEdge',
  NO_NEW_FENCES: 'ui.fenceErrorNoNew',
  NOT_ENOUGH_WOOD: 'ui.fenceErrorNoWood',
  FENCE_NOT_CONNECTED: 'ui.fenceErrorNotConnected',
  NO_ENCLOSED_AREA: 'ui.fenceErrorNotClosed',
}

const fenceCommitErrorText = (locale: Locale, code: string, selected: number): string => {
  if (code === 'log.payFail') return t(locale, code)
  const key = `fence.error.${code}`
  const specific = t(locale, key)
  if (specific !== key) return specific
  const fallback = Object.hasOwn(fenceErrorKeys, code) ? fenceErrorKeys[code] : 'ui.fenceErrorUnknown'
  return t(locale, fallback, { edges: t(locale, 'ui.interactionFenceSelectSubtitle', { selected }) })
}

export type FarmSelectionSubmitDraft = Omit<
  InteractionSubmitDraft,
  | 'value'
  | 'animalReorgZones'
  | 'feedSelections'
  | 'heatingPayment'
  | 'occupationCardIds'
  | 'resourceCounts'
  | 'resourceBatchExchange'
>

export type FarmSelectionDraftPresentationInput = {
  interactionPresentationPlan: InteractionPresentationPlan
  locale: Locale
  displayPlayer?: (Pick<PlayerState, 'resources'> & Partial<CanalFarm>) | null
  players?: readonly Pick<PlayerState, 'id' | 'name' | 'color' | 'nameIsDefault'>[]
}

export type FarmSelectionDraftPresentation = ReturnType<typeof useFarmSelectionDraftPresentation>

const farmInteractionFromPlan = (
  plan: InteractionPresentationPlan,
): InteractionFarmSelection | null =>
  plan.kind === 'farm-fence-selection' ||
  plan.kind === 'farm-canal-selection' ||
  plan.kind === 'farm-room-selection' ||
  plan.kind === 'farm-stable-selection' ||
  plan.kind === 'farm-plow-selection' ||
  plan.kind === 'farm-sow-selection'
    ? plan.farm
    : null

const selectionInteractionFromPlan = (
  plan: InteractionPresentationPlan,
): InteractionSelection | null =>
  plan.kind === 'position-selection' || plan.kind === 'occupation-hand-selection'
    ? plan.selection
    : null

const groupKeysForSow = (farmInteraction: InteractionFarmSelection | null) => {
  const map = new Map<string, string | undefined>()
  if (farmInteraction?.farmType === 'sow') {
    farmInteraction.selectableFields.forEach((entry) => {
      map.set(positionKey(entry.tile), entry.groupKey)
    })
  }
  return map
}

const groupKeysForPositionSelection = (selectionInteraction: InteractionSelection | null) => {
  const map = new Map<string, string | undefined>()
  if (selectionInteraction?.kind === 'farm-position') {
    selectionInteraction.selectablePositions.forEach((entry) => {
      map.set(positionKey(entry), entry.groupKey)
    })
  }
  return map
}

const cropCount = (
  selections: Record<string, PendingSowCrop>,
  crop: PendingSowCrop,
) => Object.values(selections).filter((value) => value === crop).length

export const NO_SOW_REMAINING = Object.fromEntries(FIELD_CROPS.map((crop) => [crop, 0])) as Record<FieldCrop, number>

export const useFarmSelectionDraftPresentation = ({
  interactionPresentationPlan,
  locale,
  displayPlayer,
  players = [],
}: FarmSelectionDraftPresentationInput) => {
  const farmDraft = useFarmSelection()
  const {
    fencePlacementMode,
    setFencePlacementMode,
    setCanalError,
    setFenceError,
    setPendingCanalEdges,
    setPendingSpecialStable,
    setPendingFenceEdges,
    setPendingFenceSources,
    setPendingPalisadeEdges,
    setPendingPlowTile,
    setPendingPositionSelections,
    setPendingRoomTiles,
    setPendingSowSelections,
    setPendingStableTiles,
    setPlowError,
    setRoomError,
    setSelectedFenceSourcePlayerId,
    setSowError,
    setStableError,
  } = farmDraft
  const farmInteraction = farmInteractionFromPlan(interactionPresentationPlan)
  const selectionInteraction = selectionInteractionFromPlan(interactionPresentationPlan)
  useEffect(() => {
    const retainTiles = (selected: FarmTilePosition[], allowed: readonly FarmTilePosition[], max = Infinity) => {
      const keys = new Set(allowed.map(positionKey))
      const next = selected.filter(tile => keys.has(positionKey(tile))).slice(0, max)
      return next.length === selected.length ? selected : next
    }
    if (farmInteraction?.farmType === 'room') {
      setPendingRoomTiles(selected => retainTiles(selected, farmInteraction.selectableTiles, farmInteraction.maxSelections))
    } else if (farmInteraction?.farmType === 'stable') {
      setPendingStableTiles(selected => retainTiles(selected, farmInteraction.selectableTiles, farmInteraction.maxSelections))
      const keys = new Set(farmInteraction.specialStablePositions?.map(positionKey))
      setPendingSpecialStable(selected => selected && keys.has(positionKey(selected)) ? selected : null)
    } else if (farmInteraction?.farmType === 'plow') {
      const keys = new Set(farmInteraction.selectableTiles.map(positionKey))
      setPendingPlowTile(selected => selected && keys.has(positionKey(selected)) ? selected : null)
    } else if (farmInteraction?.farmType === 'fence') {
      const keys = new Set(farmInteraction.selectableEdges)
      const retainEdges = (selected: string[]) => {
        const next = selected.filter(edge => keys.has(edge))
        return next.length === selected.length ? selected : next
      }
      setPendingFenceEdges(retainEdges)
      setPendingPalisadeEdges(retainEdges)
    } else if (farmInteraction?.farmType === 'canal') {
      const keys = new Set(farmInteraction.selectableEdges)
      setPendingCanalEdges(selected =>
        selected.length <= farmInteraction.maxSelections && selected.every(edge => keys.has(edge)) ? selected : [])
    } else if (farmInteraction?.farmType === 'sow') {
      const crops = new Map(farmInteraction.selectableFields.map(field => [positionKey(field.tile), field.allowedCrops]))
      setPendingSowSelections(selected => {
        const next = Object.fromEntries(Object.entries(selected).filter(([key, crop]) => crops.get(key)?.includes(crop)))
        return Object.keys(next).length === Object.keys(selected).length ? selected : next
      })
    }
    if (selectionInteraction?.kind === 'farm-position') {
      const keys = new Set(selectionInteraction.selectablePositions.map(positionKey))
      setPendingPositionSelections(selected => {
        const kept = new Set([...selected].filter(key => keys.has(key)).slice(0, selectionInteraction.maxSelections))
        const next = selectionInteraction.connectedTo ? keepConnectedKeys(kept, selectionInteraction.connectedTo) : kept
        return next.size === selected.size ? selected : next
      })
    }
  }, [farmInteraction, selectionInteraction, setPendingRoomTiles, setPendingStableTiles, setPendingSpecialStable,
    setPendingPlowTile, setPendingCanalEdges, setPendingFenceEdges, setPendingPalisadeEdges, setPendingSowSelections, setPendingPositionSelections])
  const canalStep = farmInteraction?.farmType === 'canal' ? farmInteraction.step : undefined
  useEffect(() => {
    setPendingCanalEdges(selected => selected.length > 0 ? [] : selected)
  }, [canalStep, setPendingCanalEdges])
  const borrowedFenceSource =
    farmInteraction?.farmType === 'fence' ? farmInteraction.fenceSource : undefined
  const isBorrowedFenceSelection = borrowedFenceSource?.kind === 'borrowed'
  const ordinaryOnly = isBorrowedFenceSelection || (farmInteraction?.farmType === 'fence' && farmInteraction.purchasePreview?.ordinaryOnly)

  useEffect(() => {
    if (ordinaryOnly && fencePlacementMode === 'palisade') {
      setFencePlacementMode('fence')
    }
  }, [fencePlacementMode, ordinaryOnly, setFencePlacementMode])

  const maxRoomSelections =
    farmInteraction?.farmType === 'room' ? farmInteraction.maxSelections : 0
  const roomLimitToDisplay = farmInteraction?.farmType === 'room' && maxRoomSelections < farmInteraction.selectableTiles.length
    ? maxRoomSelections : undefined
  const maxCanalSelections =
    farmInteraction?.farmType === 'canal' ? farmInteraction.maxSelections : 0
  const maxStableSelections =
    farmInteraction?.farmType === 'stable' ? farmInteraction.maxSelections : 0
  const maxSowSelections =
    farmInteraction?.farmType === 'sow' ? farmInteraction.maxSelections : undefined
  const maxSowSeedSelections =
    farmInteraction?.farmType === 'sow' ? farmInteraction.maxSeedSelections : undefined
  const maxPositionSelections =
    selectionInteraction?.kind === 'farm-position'
      ? selectionInteraction.maxSelections
      : 0
  const groupKeyByTile = useMemo(
    () => groupKeysForSow(farmInteraction),
    [farmInteraction],
  )
  const positionGroupKeyByTile = useMemo(
    () => groupKeysForPositionSelection(selectionInteraction),
    [selectionInteraction],
  )

  const pendingFenceSet = useMemo(
    () => new Set(farmDraft.pendingFenceEdges),
    [farmDraft.pendingFenceEdges],
  )
  const canalFarm = useMemo<CanalFarm>(() => ({
    canals: displayPlayer?.canals ?? [],
    roomTiles: displayPlayer?.roomTiles ?? [],
    farmyardExtensions: displayPlayer?.farmyardExtensions,
  }), [displayPlayer?.canals, displayPlayer?.farmyardExtensions, displayPlayer?.roomTiles])
  const pendingCanalSet = useMemo(
    () => new Set(farmDraft.pendingCanalEdges),
    [farmDraft.pendingCanalEdges],
  )
  const isBuildingCanals = farmInteraction?.farmType === 'canal' && farmInteraction.step === undefined
  const canalSelectableSet = useMemo(() => {
    if (farmInteraction?.farmType !== 'canal') return new Set<string>()
    const allowed = new Set(farmInteraction.selectableEdges)
    const reachable = isBuildingCanals ? getNextCanalEdges(canalFarm, farmDraft.pendingCanalEdges) : farmInteraction.selectableEdges
    const next = farmDraft.pendingCanalEdges.length < farmInteraction.maxSelections
      ? reachable.filter((edge) => allowed.has(edge))
      : []
    return new Set([...farmDraft.pendingCanalEdges, ...next])
  }, [canalFarm, farmDraft.pendingCanalEdges, farmInteraction, isBuildingCanals])
  const minCanalSelections = farmInteraction?.farmType === 'canal' ? farmInteraction.minSelections ?? 1 : 0
  const connectedTo = selectionInteraction?.kind === 'farm-position' ? selectionInteraction.connectedTo : undefined
  const connectedPositionSet = useMemo(() => {
    if (selectionInteraction?.kind !== 'farm-position' || !connectedTo) return undefined
    const picked = farmDraft.pendingPositionSelections
    const next = picked.size < maxPositionSelections
      ? getNextConnectedPositions(selectionInteraction.selectablePositions,
          [...connectedTo, ...[...picked].flatMap(key => parsePositionKey(key) ?? [])]).map(positionKey)
      : []
    return new Set([...picked, ...next])
  }, [connectedTo, farmDraft.pendingPositionSelections, maxPositionSelections, selectionInteraction])
  const pendingPalisadeSet = useMemo(
    () => new Set(farmDraft.pendingPalisadeEdges),
    [farmDraft.pendingPalisadeEdges],
  )
  const plowSelectableSet = useMemo(
    () =>
      new Set(
        farmInteraction?.farmType === 'plow'
          ? farmInteraction.selectableTiles.map((tile) => positionKey(tile))
          : [],
      ),
    [farmInteraction],
  )
  const sowRemaining = useMemo(() => Object.fromEntries(FIELD_CROPS.map((crop) => [
    crop, Math.max(0, (displayPlayer?.resources[crop] ?? 0) - cropCount(farmDraft.pendingSowSelections, crop)),
  ])) as Record<FieldCrop, number>, [displayPlayer?.resources, farmDraft.pendingSowSelections])

  const submitDraft = useMemo<FarmSelectionSubmitDraft>(() => ({
    positionSelectionKeys: [...farmDraft.pendingPositionSelections],
    fenceEdges: farmDraft.pendingFenceEdges,
    palisadeEdges: farmDraft.pendingPalisadeEdges,
    fenceSources: farmDraft.pendingFenceSources,
    canalEdges: farmDraft.pendingCanalEdges,
    roomTiles: farmDraft.pendingRoomTiles,
    stableTiles: farmDraft.pendingStableTiles,
    specialStable: farmDraft.pendingSpecialStable,
    plowTile: farmDraft.pendingPlowTile,
    sowSelections: farmDraft.pendingSowSelections,
  }), [
    farmDraft.pendingCanalEdges,
    farmDraft.pendingFenceEdges,
    farmDraft.pendingFenceSources,
    farmDraft.pendingSpecialStable,
    farmDraft.pendingPalisadeEdges,
    farmDraft.pendingPlowTile,
    farmDraft.pendingPositionSelections,
    farmDraft.pendingRoomTiles,
    farmDraft.pendingSowSelections,
    farmDraft.pendingStableTiles,
  ])

  const projectionDraft = useMemo(() => ({
    pendingRoomTiles: farmDraft.pendingRoomTiles,
    pendingStableTiles: farmDraft.pendingStableTiles,
    pendingSpecialStable: farmDraft.pendingSpecialStable,
  }), [farmDraft.pendingSpecialStable, farmDraft.pendingRoomTiles, farmDraft.pendingStableTiles])

  const farmBoardDraft = useMemo(() => ({
    maxStableSelections,
    plowSelectableSet,
    pendingPlowTile: farmDraft.pendingPlowTile,
    pendingPositionSelections: farmDraft.pendingPositionSelections,
    pendingSowSelections: farmDraft.pendingSowSelections,
    sowRemaining,
    pendingFenceSet,
    pendingFenceSourceMap: isBorrowedFenceSelection ? farmDraft.pendingFenceSources : undefined,
    pendingPalisadeSet,
    pendingCanalSet,
    canalSelectableSet,
    connectedPositionSet,
    fencePlacementMode: ordinaryOnly ? 'fence' as const : farmDraft.fencePlacementMode,
  }), [
    canalSelectableSet,
    connectedPositionSet,
    farmDraft.fencePlacementMode,
    farmDraft.pendingFenceSources,
    farmDraft.pendingPlowTile,
    farmDraft.pendingPositionSelections,
    farmDraft.pendingSowSelections,
    isBorrowedFenceSelection,
    ordinaryOnly,
    maxStableSelections,
    pendingCanalSet,
    pendingFenceSet,
    pendingPalisadeSet,
    plowSelectableSet,
    sowRemaining,
  ])

  const pendingFenceEdgesLength = farmDraft.pendingFenceEdges.length + farmDraft.pendingPalisadeEdges.length
  const fenceErrorText: string | null = farmDraft.fenceError
    ? fenceCommitErrorText(locale, farmDraft.fenceError.code, pendingFenceEdgesLength)
    : null
  const canalErrorText: string | null = farmDraft.canalError
    ? t(locale, farmCommitErrorMessageKey('canal', farmDraft.canalError))
    : null
  const roomErrorText: string | null = farmDraft.roomError
    ? t(locale, farmCommitErrorMessageKey('room', farmDraft.roomError))
    : null
  const stableErrorText: string | null = farmDraft.stableError
    ? t(locale, farmCommitErrorMessageKey('stable', farmDraft.stableError))
    : null
  const plowErrorText: string | null = farmDraft.plowError
    ? t(locale, farmCommitErrorMessageKey('plow', farmDraft.plowError))
    : null
  const sowErrorText: string | null = farmDraft.sowError
    ? t(locale, farmCommitErrorMessageKey('sow', farmDraft.sowError))
    : null

  const interactionBarDraft = useMemo(() => ({
    pendingRoomTilesLength: farmDraft.pendingRoomTiles.length,
    maxRoomSelections: roomLimitToDisplay,
    pendingFenceEdgesLength,
    pendingCanalEdgesLength: farmDraft.pendingCanalEdges.length,
    maxCanalSelections,
    minCanalSelections,
    pendingStableTilesLength: farmDraft.pendingStableTiles.length,
    maxStableSelections,
    pendingSpecialStableSelected: farmDraft.pendingSpecialStable !== null,
    pendingSowSelectionsLength: Object.keys(farmDraft.pendingSowSelections).length,
    hasPendingPlowSelection: farmDraft.pendingPlowTile !== null,
    pendingPositionSelectionsLength: farmDraft.pendingPositionSelections.size,
    maxPositionSelections,
    fenceErrorText,
    canalErrorText,
    roomErrorText,
    stableErrorText,
    plowErrorText,
    sowErrorText,
    fencePlacementMode: farmDraft.fencePlacementMode,
  }), [
    canalErrorText,
    farmDraft.fencePlacementMode,
    farmDraft.pendingCanalEdges,
    farmDraft.pendingSpecialStable,
    farmDraft.pendingPlowTile,
    farmDraft.pendingPositionSelections,
    farmDraft.pendingRoomTiles,
    farmDraft.pendingSowSelections,
    farmDraft.pendingStableTiles,
    fenceErrorText,
    maxCanalSelections,
    minCanalSelections,
    maxPositionSelections,
    roomLimitToDisplay,
    maxStableSelections,
    pendingFenceEdgesLength,
    plowErrorText,
    roomErrorText,
    sowErrorText,
    stableErrorText,
  ])

  const borrowedFenceSources = useMemo(() => {
    if (!isBorrowedFenceSelection || !borrowedFenceSource) return undefined
    return {
      donors: Object.entries(borrowedFenceSource.donorCaps).map(([playerId, cap]) => {
        const donor = players.find((player) => player.id === playerId)
        return {
          playerId,
          name: donor ? getPlayerDisplayName(locale, donor.name, players.indexOf(donor), donor.nameIsDefault) : playerId,
          color: donor?.color ?? 'black',
          cap,
          allocated: Object.values(farmDraft.pendingFenceSources).filter((id) => id === playerId).length,
        }
      }),
      selectedPlayerId: farmDraft.selectedFenceSourcePlayerId,
      onSelect: farmDraft.setSelectedFenceSourcePlayerId,
      hasMissingSources: farmDraft.pendingFenceEdges.some((edgeId) => !farmDraft.pendingFenceSources[edgeId]),
    }
  }, [
    borrowedFenceSource,
    farmDraft.pendingFenceEdges,
    farmDraft.pendingFenceSources,
    farmDraft.selectedFenceSourcePlayerId,
    farmDraft.setSelectedFenceSourcePlayerId,
    isBorrowedFenceSelection,
    locale,
    players,
  ])

  const setCommitError = useCallback((farmType: FarmCommitType, error?: string) => {
    if (farmType === 'fence') {
      setFenceError({ code: error ?? 'UNKNOWN', edges: [], newEdges: [] })
      return
    }
    if (farmType === 'canal') {
      setCanalError(error ?? 'UNKNOWN')
      return
    }
    if (farmType === 'room') {
      setRoomError(error ?? 'UNKNOWN')
      return
    }
    if (farmType === 'stable') {
      setStableError(error ?? 'UNKNOWN')
      return
    }
    if (farmType === 'plow') {
      setPlowError(error ?? 'UNKNOWN')
      return
    }
    setSowError(error ?? 'UNKNOWN')
  }, [setCanalError, setFenceError, setPlowError, setRoomError, setSowError, setStableError])

  const setSubmitError = useCallback((
    farmType: FarmCommitType,
    error: string | FenceSubmitError,
  ) => {
    if (farmType === 'fence' && typeof error !== 'string') {
      setFenceError(error)
      return
    }
    setCommitError(farmType, typeof error === 'string' ? error : error.code)
  }, [setCommitError, setFenceError])

  const reset = useCallback(() => {
    setPendingFenceEdges([])
    setPendingPalisadeEdges([])
    setPendingFenceSources({})
    setSelectedFenceSourcePlayerId(null)
    setFenceError(null)
    setPendingCanalEdges([])
    setCanalError(null)
    setPendingRoomTiles([])
    setRoomError(null)
    setPendingStableTiles([])
    setPendingSpecialStable(null)
    setStableError(null)
    setPendingPlowTile(null)
    setPlowError(null)
    setPendingSowSelections({})
    setSowError(null)
    setPendingPositionSelections(new Set())
  }, [
    setCanalError,
    setFenceError,
    setPendingCanalEdges,
    setPendingSpecialStable,
    setPendingFenceEdges,
    setPendingFenceSources,
    setPendingPalisadeEdges,
    setPendingPlowTile,
    setPendingPositionSelections,
    setPendingRoomTiles,
    setPendingSowSelections,
    setPendingStableTiles,
    setPlowError,
    setRoomError,
    setSelectedFenceSourcePlayerId,
    setSowError,
    setStableError,
  ])

  const controls = useMemo(() => ({
    toggleFenceEdge: (edgeId: string) =>
      farmDraft.toggleFenceEdge(
        edgeId,
        isBorrowedFenceSelection && borrowedFenceSource
          ? {
              donorCaps: borrowedFenceSource.donorCaps,
              isBorderEdge: (candidate) => isFarmyardBorderEdge(displayPlayer ?? undefined, candidate),
            }
          : { isBorderEdge: (candidate) => isFarmyardBorderEdge(displayPlayer ?? undefined, candidate) },
      ),
    toggleCanalEdge: (edgeId: string) =>
      farmDraft.toggleCanalEdge(isBuildingCanals ? canalFarm : null, edgeId, maxCanalSelections),
    setSelectedFenceSourcePlayerId: farmDraft.setSelectedFenceSourcePlayerId,
    setFencePlacementMode: farmDraft.setFencePlacementMode,
    toggleRoomTile: (tile: FarmTilePosition) =>
      farmDraft.toggleRoomTile(tile, maxRoomSelections, positionKey),
    toggleStableTile: (tile: FarmTilePosition) =>
      farmDraft.toggleStableTile(tile, maxStableSelections, positionKey),
    toggleSpecialStable: (tile: FarmTilePosition) =>
      farmDraft.toggleSpecialStable(tile, positionKey),
    togglePlowTile: (tile: FarmTilePosition) =>
      farmDraft.togglePlowTile(tile, positionKey),
    updateSowSelection: (tile: FarmTilePosition, value: string) =>
      farmDraft.updateSowSelection(tile, value, maxSowSelections, positionKey, groupKeyByTile, maxSowSeedSelections),
    togglePositionSelection: (tile: FarmTilePosition) =>
      farmDraft.togglePositionSelection(
        tile,
        maxPositionSelections,
        positionKey,
        positionGroupKeyByTile,
        connectedTo,
      ),
  }), [
    borrowedFenceSource,
    canalFarm,
    connectedTo,
    displayPlayer,
    farmDraft,
    groupKeyByTile,
    isBuildingCanals,
    isBorrowedFenceSelection,
    maxCanalSelections,
    maxPositionSelections,
    maxRoomSelections,
    maxSowSelections,
    maxSowSeedSelections,
    maxStableSelections,
    positionGroupKeyByTile,
  ])

  return {
    farmInteraction,
    selectionInteraction,
    occupationHandInteraction:
      selectionInteraction?.kind === 'occupation-hand' ? selectionInteraction : null,
    isBorrowedFenceSelection,
    submitDraft,
    projectionDraft,
    farmBoardDraft,
    interactionBarDraft,
    borrowedFenceSources,
    controls,
    setCommitError,
    setSubmitError,
    reset,
  }
}
