import type { WebSocket } from 'ws'
import type { HistoryReferenceEnvelope, StateUpdateEnvelope } from '../../shared/contract/protocol/game'
import { measure, sendObserved } from '../observability/metrics'

type HistoryBaseline = { roomId: string; version: number; key: string }

const historyBaseline = ({ roomId, version, payload }: StateUpdateEnvelope): HistoryBaseline | undefined => {
  const window = payload.historyWindow
  if (!window) return
  const { branchId, projectionHeads, operationGroupIds, streamLengths, nextCursor } = window
  const names = payload.state.players.map(player => [player.id, player.name])
  return { roomId, version, key: JSON.stringify([branchId, projectionHeads, operationGroupIds, streamLengths, nextCursor, names]) }
}

const withoutHistory = (env: StateUpdateEnvelope): HistoryReferenceEnvelope => {
  const { historyWindow, state, ...payload } = env.payload
  const { log: _log, events: _events, publicEventArchive: _archive, ...body } = state
  return {
    ...env,
    sync: 'history-reference',
    baseVersion: env.version - 1,
    branchId: historyWindow!.branchId,
    payload: { ...payload, state: body },
  }
}

export class HistoryBroadcast {
  private readonly baselines = new WeakMap<WebSocket, HistoryBaseline | null>()

  declare(ws: WebSocket, enabled: boolean): void {
    if (enabled) this.baselines.set(ws, null)
    else this.baselines.delete(ws)
  }

  reset(ws: WebSocket): void {
    if (this.baselines.has(ws)) this.baselines.set(ws, null)
  }

  send(sockets: readonly WebSocket[], env: StateUpdateEnvelope): number {
    let full: string | undefined
    let reference: string | undefined
    let current: HistoryBaseline | undefined
    let bytes = 0
    for (const ws of sockets) {
      const previous = this.baselines.get(ws)
      if (previous !== undefined) current ??= historyBaseline(env)
      const reuse = previous && current && previous.roomId === current.roomId &&
        current.version === previous.version + 1 && current.key === previous.key &&
        env.cause !== 'undo' && env.cause !== 'reconnect' && env.cause !== 'dev' &&
        !env.payload.publicEventCancellations?.length
      const encoded = reuse
        ? reference ??= measure('json', () => JSON.stringify(withoutHistory(env)))
        : full ??= measure('json', () => JSON.stringify(env))
      this.reset(ws)
      const sent = sendObserved(ws, env, undefined, encoded)
      if (sent && previous !== undefined && current) this.baselines.set(ws, current)
      bytes += sent
    }
    return bytes
  }
}
