import type { GameState } from '../types'

export type HistoryDisplayRecord = {
  recordId: string
  operationGroupId: string
  projectionHash: string
  participantRoles?: Record<string, string>
}
export type HistoryProjectionAnchor = { recordId: string; projectionHash: string }
export type HistoryWindow = {
  branchId: string
  projectionHeads: Array<HistoryProjectionAnchor | null>
  streamLengths?: number[]
  operationGroupIds: string[]
  nextCursor: string | null
  logRecords: HistoryDisplayRecord[]
  eventRecords: HistoryDisplayRecord[]
  archiveRecords: HistoryDisplayRecord[]
}
export type RoomHistoryPage = Pick<GameState, 'log' | 'events' | 'publicEventArchive'> & { window: HistoryWindow }
