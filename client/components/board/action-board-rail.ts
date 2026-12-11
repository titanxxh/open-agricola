import type { ActionSpace } from '../../../shared/contract/types'

const MOOR_RAIL_WIDTH = 136

export const MOOR_RAIL_ACTIONS: Record<string, { top: number; left: number; width: number; height: number; size: 's' | 'std' }> = {
  'moor-infirmary':          { top: 18,  left: 11, width: 115, height: 160, size: 'std' },
  'moor-resource-market-12': { top: 196, left: 11, width: 115, height: 94,  size: 'std' },
}

export const actionBoardRailWidth = (baseActions: readonly Pick<ActionSpace, 'id'>[]): number =>
  baseActions.some(space => MOOR_RAIL_ACTIONS[space.id]) ? MOOR_RAIL_WIDTH : 0
