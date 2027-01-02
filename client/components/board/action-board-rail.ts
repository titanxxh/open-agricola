import type { ActionSpace } from '../../../shared/contract/types'
import { EXPANSION_BOARD_WIDTH, getExpansionBoards } from '../../../shared/domain/expansion-boards'

type RailPosition = { top: number; left: number; width: number; height: number; size: 's' | 'std' }

export const actionBoardRailPositions = (
  baseActions: readonly Pick<ActionSpace, 'id'>[],
  railLeft: number,
): Record<string, RailPosition> =>
  Object.fromEntries(getExpansionBoards(baseActions).flatMap((board, index) =>
    Object.entries(board).map(([spaceId, box]) => [
      spaceId,
      { ...box, left: railLeft + index * EXPANSION_BOARD_WIDTH + box.left, size: 'std' },
    ])))

export const actionBoardRailWidth = (baseActions: readonly Pick<ActionSpace, 'id'>[]): number =>
  getExpansionBoards(baseActions).length * EXPANSION_BOARD_WIDTH
