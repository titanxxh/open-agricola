import type { HistoryReferenceEnvelope, StateUpdateEnvelope } from '../../shared/contract/protocol/game'

export const restoreSnapshotHistory = (
  message: HistoryReferenceEnvelope,
  previous: StateUpdateEnvelope | undefined,
): StateUpdateEnvelope | undefined => {
  const { baseVersion, branchId, ...envelope } = message
  if (!previous || previous.roomId !== message.roomId || previous.version !== baseVersion ||
    message.version !== baseVersion + 1 || !previous.payload.historyWindow ||
    previous.payload.historyWindow.branchId !== branchId) return
  const { historyWindow, state: { log, events, publicEventArchive } } = previous.payload
  return {
    ...envelope,
    sync: 'snapshot',
    payload: {
      ...message.payload,
      historyWindow,
      state: { ...message.payload.state, log, events, publicEventArchive },
    },
  }
}
