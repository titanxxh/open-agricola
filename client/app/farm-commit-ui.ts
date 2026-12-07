import type { FarmTilePosition } from '../../shared/contract/types'

type BorrowedFenceSource = { kind: 'borrowed'; donorCaps: Record<string, number> }

export const buildFenceCommitPayload = (
  pendingFenceEdges: string[],
  pendingPalisadeEdges: string[],
  fenceSource: BorrowedFenceSource | undefined,
  pendingFenceSources: Record<string, string>,
): {
  edges: string[]
  palisadeEdges: string[]
  fenceSources?: Record<string, string>
} => {
  if (fenceSource?.kind !== 'borrowed') {
    return {
      edges: pendingFenceEdges,
      palisadeEdges: pendingPalisadeEdges,
    }
  }
  return {
    edges: pendingFenceEdges,
    palisadeEdges: pendingPalisadeEdges,
    fenceSources: Object.fromEntries(
      pendingFenceEdges
        .filter((edgeId) => pendingFenceSources[edgeId])
        .map((edgeId) => [edgeId, pendingFenceSources[edgeId]]),
    ),
  }
}

export const buildStableCommitPayload = (
  pendingStableTiles: FarmTilePosition[],
  pendingSpecialStable: FarmTilePosition | null,
): { stables: FarmTilePosition[]; specialStable: FarmTilePosition | undefined } | null => {
  if (pendingStableTiles.length === 0 && !pendingSpecialStable) {
    return null
  }
  return { stables: pendingStableTiles, specialStable: pendingSpecialStable ?? undefined }
}
