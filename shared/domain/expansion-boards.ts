import type { ActionSpace } from '../contract/types'

type BoardSpace = { top: number; left: number; width: number; height: number }

export const EXPANSION_BOARD_WIDTH = 136

const column = (rows: Record<string, { top: number; height: number }>): Record<string, BoardSpace> =>
  Object.fromEntries(Object.entries(rows).map(([spaceId, row]) => [spaceId, { ...row, left: 11, width: 115 }]))

const MOOR_BOARD = column({ 'moor-infirmary': { top: 18, height: 598 } })
const MOOR_BOARD_12 = column({
  'moor-infirmary': { top: 18, height: 160 },
  'moor-resource-market-12': { top: 196, height: 94 },
})
const IRRIGATION_BOARD = column({
  'fruit-seeds': { top: 133, height: 74 },
  irrigation: { top: 280, height: 124 },
  trenching: { top: 426, height: 94 },
  'fruit-utilization': { top: 536, height: 124 },
})

export const getExpansionBoards = (actionSpaces: readonly Pick<ActionSpace, 'id'>[]): Record<string, BoardSpace>[] => {
  const present = (spaceId: string) => actionSpaces.some(space => space.id === spaceId)
  return [present('moor-resource-market-12') ? MOOR_BOARD_12 : MOOR_BOARD, IRRIGATION_BOARD]
    .filter(board => Object.keys(board).some(present))
}
