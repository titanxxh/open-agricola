import assert from 'node:assert/strict'
import type { GameSession } from '../../server/game/authoritative-session.ts'
import { RoomHistoryStore } from '../../server/game/persistence/room-history-store.ts'
import { serializeSessionSnapshot } from '../../shared/session/serialization.ts'

type StoredRow = Record<string, unknown>

export const captureRoomHistory = async (session: GameSession, roomId: string) => {
  const historyNodes: StoredRow[] = []
  const recoveryNodes: StoredRow[] = []
  const store = new RoomHistoryStore({
    prepare: sql => ({
      run: async input => {
        const { roomId: boundRoom, ...row } = input as StoredRow
        assert.equal(boundRoom, roomId)
        assert.match(sql, /INSERT INTO room_(history|recovery)_nodes/)
        const rows = sql.includes('room_history_nodes') ? historyNodes : recoveryNodes
        rows.push(row)
        return { changes: 1 }
      },
      all: async (...values) => {
        const match = sql.match(/INSERT INTO room_history_nodes\s*\(([^)]+)\)/)
        assert.ok(match, 'Expected a batched history insert')
        const columns = match[1]!.split(',').map(column => column.trim())
        assert.equal(values.length % columns.length, 0)
        for (let offset = 0; offset < values.length; offset += columns.length) {
          const { room_id, ...row } = Object.fromEntries(columns.map((column, i) => [column, values[offset + i]]))
          assert.equal(room_id, roomId)
          historyNodes.push(row)
        }
        return []
      },
      get: async () => undefined,
    }),
  })
  const packed = store.prepare(roomId, session.withCtx(() => serializeSessionSnapshot(session.state, session)))
  await store.write(roomId, packed.nodes, packed.recoveryNodes)
  assert.deepEqual(historyNodes.map(row => row.node_id), packed.nodes.map(node => node.id))
  assert.deepEqual(recoveryNodes.map(row => row.node_id), packed.recoveryNodes.map(node => node.id))
  return { stateJson: packed.json, historyNodes, recoveryNodes }
}
