import type { PostgresDatabase } from '../../database/postgres'
import { RoomHistoryStore } from './room-history-store'

type UnreachableRecoverySummary = { rooms: number; reclaimedRooms: number; keptRooms: number; reclaimedRecords: number }

export async function reclaimUnreachableRecovery(db: Pick<PostgresDatabase, 'prepare'>): Promise<UnreachableRecoverySummary> {
  const store = new RoomHistoryStore(db)
  const summary: UnreachableRecoverySummary = { rooms: 0, reclaimedRooms: 0, keptRooms: 0, reclaimedRecords: 0 }
  const rooms = await db.prepare(`SELECT r.id, r.state_json FROM rooms r
    WHERE EXISTS (SELECT 1 FROM room_recovery_nodes n WHERE n.room_id = r.id) ORDER BY r.id FOR UPDATE`)
    .all<{ id: string; state_json: string | null }>()
  for (const room of rooms) {
    summary.rooms += 1
    const reachable = room.state_json === null ? null : await store.reachableRecovery(room.id, room.state_json)
    if (!reachable) {
      summary.keptRooms += 1
      continue
    }
    const reclaimed = await store.reclaim(room.id, reachable)
    summary.reclaimedRecords += reclaimed
    if (reclaimed > 0) summary.reclaimedRooms += 1
  }
  return summary
}
