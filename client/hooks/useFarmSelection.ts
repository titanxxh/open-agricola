import { useState } from 'react'
import type { FarmTilePosition } from '../../shared/contract/types'
import type { PendingSowCrop } from '../types/ui'
import { isFieldCrop } from '../../shared/contract/field-crops'
import { isBorderEdge } from '../../shared/domain/farm'
import { keepConnectedCanals, type CanalFarm } from '../../shared/domain/canals'
import { keepConnectedPositions, parsePositionKey, positionKey as tileKey } from '../../shared/domain/farmyard-geometry'

export const keepConnectedKeys = (keys: ReadonlySet<string>, connectedTo: readonly FarmTilePosition[]): Set<string> =>
  new Set(keepConnectedPositions([...keys].flatMap(key => parsePositionKey(key) ?? []), connectedTo).map(tileKey))

const computeEffectiveCount = (
  selections: Record<string, PendingSowCrop>,
  groupKeyByTile: Map<string, string | undefined>,
): number => {
  const groups = new Set<string>()
  for (const tileKey of Object.keys(selections)) {
    groups.add(groupKeyByTile.get(tileKey) ?? tileKey)
  }
  return groups.size
}

export const useFarmSelection = () => {
  const [pendingFenceEdges, setPendingFenceEdges] = useState<string[]>([])
  const [pendingPalisadeEdges, setPendingPalisadeEdges] = useState<string[]>([])
  const [pendingFenceSources, setPendingFenceSources] = useState<Record<string, string>>({})
  const [selectedFenceSourcePlayerId, setSelectedFenceSourcePlayerId] = useState<string | null>(null)
  const [fencePlacementMode, setFencePlacementMode] = useState<'fence' | 'palisade'>('fence')
  const [fenceError, setFenceError] = useState<{
    code: string
    edges: string[]
    newEdges: string[]
  } | null>(null)
  const [pendingCanalEdges, setPendingCanalEdges] = useState<string[]>([])
  const [canalError, setCanalError] = useState<string | null>(null)
  const [pendingRoomTiles, setPendingRoomTiles] = useState<FarmTilePosition[]>(
    [],
  )
  const [roomError, setRoomError] = useState<string | null>(null)
  const [pendingStableTiles, setPendingStableTiles] = useState<FarmTilePosition[]>(
    [],
  )
  const [pendingSpecialStable, setPendingSpecialStable] =
    useState<FarmTilePosition | null>(null)
  const [stableError, setStableError] = useState<string | null>(null)
  const [pendingPlowTile, setPendingPlowTile] =
    useState<FarmTilePosition | null>(null)
  const [plowError, setPlowError] = useState<string | null>(null)
  const [pendingSowSelections, setPendingSowSelections] = useState<
    Record<string, PendingSowCrop>
  >({})
  const [sowError, setSowError] = useState<string | null>(null)
  const [pendingPositionSelections, setPendingPositionSelections] = useState<Set<string>>(new Set())

  const toggleFenceEdge = (
    edgeId: string,
    sourceOptions: {
      donorCaps?: Record<string, number>
      isBorderEdge?: (edgeId: string) => boolean
    } = {},
  ) => {
    const inFence = pendingFenceEdges.includes(edgeId)
    const inPalisade = pendingPalisadeEdges.includes(edgeId)
    const selectedDonor =
      selectedFenceSourcePlayerId &&
      sourceOptions.donorCaps &&
      Object.prototype.hasOwnProperty.call(sourceOptions.donorCaps, selectedFenceSourcePlayerId)
        ? selectedFenceSourcePlayerId
        : null
    const donorCap =
      selectedDonor && sourceOptions.donorCaps
        ? sourceOptions.donorCaps[selectedDonor]
        : undefined
    const donorAllocated =
      selectedDonor
        ? Object.values(pendingFenceSources).filter((id) => id === selectedDonor).length
        : 0

    if (fencePlacementMode === 'fence') {
      if (
        !inFence &&
        selectedDonor &&
        donorCap !== undefined &&
        donorAllocated >= donorCap
      ) {
        return
      }
      if (inFence) {
        setPendingFenceEdges((prev) => prev.filter((e) => e !== edgeId))
        setPendingFenceSources((prev) => {
          if (!Object.prototype.hasOwnProperty.call(prev, edgeId)) return prev
          const next = { ...prev }
          delete next[edgeId]
          return next
        })
      }
      else if (inPalisade) {
        setPendingPalisadeEdges((prev) => prev.filter((e) => e !== edgeId))
        setPendingFenceEdges((prev) => [...prev, edgeId])
        if (selectedDonor) {
          setPendingFenceSources((prev) => ({ ...prev, [edgeId]: selectedDonor }))
        }
      } else setPendingFenceEdges((prev) => [...prev, edgeId])
      if (!inFence && !inPalisade && selectedDonor) {
        if (donorCap !== undefined && donorAllocated >= donorCap) return
        setPendingFenceSources((prev) => ({ ...prev, [edgeId]: selectedDonor }))
      }
    } else {
      const canUseAsBorder = sourceOptions.isBorderEdge ?? isBorderEdge
      if (!canUseAsBorder(edgeId)) return
      if (inPalisade) setPendingPalisadeEdges((prev) => prev.filter((e) => e !== edgeId))
      else if (inFence) {
        setPendingFenceEdges((prev) => prev.filter((e) => e !== edgeId))
        setPendingFenceSources((prev) => {
          if (!Object.prototype.hasOwnProperty.call(prev, edgeId)) return prev
          const next = { ...prev }
          delete next[edgeId]
          return next
        })
        setPendingPalisadeEdges((prev) => [...prev, edgeId])
      } else setPendingPalisadeEdges((prev) => [...prev, edgeId])
    }
    setFenceError(null)
  }

  const toggleCanalEdge = (farm: CanalFarm | null, edgeId: string, maxCanalSelections: number) => {
    setPendingCanalEdges((prev) => {
      if (prev.includes(edgeId)) {
        const kept = prev.filter((edge) => edge !== edgeId)
        return farm ? keepConnectedCanals(farm, kept) : kept
      }
      return prev.length < maxCanalSelections ? [...prev, edgeId] : prev
    })
    setCanalError(null)
  }

  const toggleRoomTile = (
    tile: FarmTilePosition,
    maxRoomSelections: number,
    positionKey: (tile: FarmTilePosition) => string,
  ) => {
    const key = positionKey(tile)
    setPendingRoomTiles((prev) => {
      const set = new Set(prev.map((item) => positionKey(item)))
      if (set.has(key)) {
        return prev.filter((item) => positionKey(item) !== key)
      }
      if (prev.length >= maxRoomSelections) return prev
      return [...prev, tile]
    })
    setRoomError(null)
  }

  const toggleStableTile = (
    tile: FarmTilePosition,
    maxStableSelections: number,
    positionKey: (tile: FarmTilePosition) => string,
  ) => {
    const key = positionKey(tile)
    setPendingStableTiles((prev) => {
      const set = new Set(prev.map((item) => positionKey(item)))
      if (set.has(key)) {
        return prev.filter((item) => positionKey(item) !== key)
      }
      if (prev.length >= maxStableSelections) return prev
      return [...prev, tile]
    })
    setStableError(null)
  }

  const toggleSpecialStable = (
    tile: FarmTilePosition,
    positionKey: (tile: FarmTilePosition) => string,
  ) => {
    setPendingSpecialStable((prev) => {
      if (prev && positionKey(prev) === positionKey(tile)) {
        return null
      }
      return tile
    })
    setStableError(null)
  }

  const togglePlowTile = (
    tile: FarmTilePosition,
    positionKey: (tile: FarmTilePosition) => string,
  ) => {
    const key = positionKey(tile)
    setPendingPlowTile((prev) => {
      if (prev && positionKey(prev) === key) {
        return null
      }
      return tile
    })
    setPlowError(null)
  }

  const updateSowSelection = (
    tile: FarmTilePosition,
    value: string,
    maxSowSelections: number | undefined,
    positionKey: (tile: FarmTilePosition) => string,
    groupKeyByTile: Map<string, string | undefined> = new Map(),
    maxSeedSelections?: number,
  ) => {
    const key = positionKey(tile)
    setPendingSowSelections((prev) => {
      if (!value) {
        const next = { ...prev }
        delete next[key]
        return next
      }
      if (!isFieldCrop(value)) return prev
      const alreadySelected = Object.prototype.hasOwnProperty.call(prev, key)
      if (!alreadySelected && typeof maxSeedSelections === 'number' && Object.keys(prev).length >= maxSeedSelections) return prev
      if (
        !alreadySelected &&
        typeof maxSowSelections === 'number' &&
        maxSowSelections >= 0
      ) {
        const candidate: Record<string, PendingSowCrop> = {
          ...prev,
          [key]: value as PendingSowCrop,
        }
        if (computeEffectiveCount(candidate, groupKeyByTile) > maxSowSelections) {
          return prev
        }
      }
      return { ...prev, [key]: value as PendingSowCrop }
    })
    setSowError(null)
  }

  const togglePositionSelection = (
    tile: FarmTilePosition,
    maxPositionSelections: number,
    positionKey: (tile: FarmTilePosition) => string,
    groupKeyByTile: Map<string, string | undefined>,
    connectedTo?: readonly FarmTilePosition[],
  ) => {
    const key = positionKey(tile)
    setPendingPositionSelections((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        const groupKey = groupKeyByTile.get(key)
        if (groupKey) {
          for (const selectedKey of next) {
            if (groupKeyByTile.get(selectedKey) === groupKey) next.delete(selectedKey)
          }
        }
        if (next.size < maxPositionSelections) next.add(key)
      }
      return connectedTo ? keepConnectedKeys(next, connectedTo) : next
    })
  }

  return {
    pendingFenceEdges,
    setPendingFenceEdges,
    pendingPalisadeEdges,
    setPendingPalisadeEdges,
    pendingFenceSources,
    setPendingFenceSources,
    selectedFenceSourcePlayerId,
    setSelectedFenceSourcePlayerId,
    fencePlacementMode,
    setFencePlacementMode,
    fenceError,
    setFenceError,
    pendingCanalEdges,
    setPendingCanalEdges,
    canalError,
    setCanalError,
    pendingRoomTiles,
    setPendingRoomTiles,
    roomError,
    setRoomError,
    pendingStableTiles,
    setPendingStableTiles,
    pendingSpecialStable,
    setPendingSpecialStable,
    stableError,
    setStableError,
    pendingPlowTile,
    setPendingPlowTile,
    plowError,
    setPlowError,
    pendingSowSelections,
    setPendingSowSelections,
    sowError,
    setSowError,
    toggleFenceEdge,
    toggleCanalEdge,
    toggleRoomTile,
    toggleStableTile,
    toggleSpecialStable,
    togglePlowTile,
    updateSowSelection,
    pendingPositionSelections,
    setPendingPositionSelections,
    togglePositionSelection,
  }
}
