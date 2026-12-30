import type { ActionSpace } from '../../../shared/contract/types'

type RailPosition = { top: number; left: number; width: number; height: number; size: 's' | 'std' }

const RAIL_WIDTH = 136
const RAIL_GAP = 18

const railSpaceHeights: Record<string, number> = {
  'moor-infirmary': 160,
  'moor-resource-market-12': 94,
  'fruit-seeds': 74,
  irrigation: 124,
  'fruit-utilization': 124,
  trenching: 94,
}

export const actionBoardRailPositions = (
  baseActions: readonly Pick<ActionSpace, 'id'>[],
): Record<string, RailPosition> => {
  const present = new Set(baseActions.map(space => space.id))
  const positions: Record<string, RailPosition> = {}
  let top = RAIL_GAP
  for (const [spaceId, height] of Object.entries(railSpaceHeights)) {
    if (!present.has(spaceId)) continue
    positions[spaceId] = { top, left: 11, width: 115, height, size: 'std' }
    top += height + RAIL_GAP
  }
  return positions
}

export const actionBoardRailWidth = (baseActions: readonly Pick<ActionSpace, 'id'>[]): number =>
  Object.keys(actionBoardRailPositions(baseActions)).length > 0 ? RAIL_WIDTH : 0
