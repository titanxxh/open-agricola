import type { PostgresDatabase } from '../../database/postgres'
import { isBlockedHostPending } from '../../../shared/engine/pending-validation'
import { encodeRoomBody, parseRoomBody } from './room-body-codec'
import { recoveryNodeChecksum } from './room-history-store'

type Json = Record<string, unknown>
type StoredRecoveryNode = { node_id: string; kind: string; body_json: string; checksum: string }
type CheckpointRewrite = StoredRecoveryNode & { previousChecksum: string }
type RetainedUndoHistoryRewrite = {
  outcome: 'changed' | 'untouched' | 'unreadable'
  blockedHost: boolean
  stateJson: string
  checkpoints: CheckpointRewrite[]
}
type RetainedUndoHistorySummary = {
  rooms: number
  changed: number
  untouched: number
  unreadable: number
  blockedHost: number
  checkpointsRewritten: number
}

const RETIRED_FRAME_FIELDS = ['undoBoundaryOnResolve']
const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const records = (value: unknown): Json[] => Array.isArray(value) ? value.filter(isRecord) : []
const framesOf = (cursor: Json): Json[] => records(isRecord(cursor.engineStackCursor) ? cursor.engineStackCursor.frames : undefined)

const pendingEnvelopes = (frame: Json): Json[] => {
  const snapshot = isRecord(frame.engineSnapshot) ? frame.engineSnapshot : {}
  return [
    ...records(snapshot.pendingData).map(entry => entry.pending),
    ...records(snapshot.treeCursor).map(node => isRecord(node.data) ? node.data.pending : undefined),
  ].filter(isRecord)
}

const waitsOnBlockedHost = (cursor: Json): boolean => framesOf(cursor).some(frame =>
  pendingEnvelopes(frame).some(pending => isBlockedHostPending({
    request: isRecord(pending.request) ? pending.request : {},
    syntheticKind: pending.syntheticKind,
    alreadySatisfied: pending.alreadySatisfied,
  })))

const clearCursor = (cursor: Json, historyKey: 'undoHistory' | 'history'): boolean => {
  let changed = false
  if (!waitsOnBlockedHost(cursor) && Array.isArray(cursor[historyKey]) && cursor[historyKey].length > 0) {
    cursor[historyKey] = []
    changed = true
  }
  if (cursor.actionStartIndex !== null && cursor.actionStartIndex !== undefined) {
    cursor.actionStartIndex = null
    changed = true
  }
  for (const frame of framesOf(cursor)) {
    for (const field of RETIRED_FRAME_FIELDS) {
      if (!Object.hasOwn(frame, field)) continue
      delete frame[field]
      changed = true
    }
  }
  return changed
}

const decode = (stateJson: string) => {
  const outer: unknown = JSON.parse(stateJson)
  const body = parseRoomBody(stateJson)
  if (!isRecord(outer) || !Object.hasOwn(outer, 'roomBodyEncoding')) return { body, encode: (json: string) => json }
  const { roomBodyEncoding: _encoding, data: _data, ...queryFields } = outer
  return { body, encode: (json: string) => encodeRoomBody(json, queryFields as { state: object; sessionCursor: object }) }
}

const checkpointRecords = (cursor: Json) =>
  [...records(cursor.provisionalContinuationScopes), ...records(cursor.undoContinuationScopes), ...records(cursor.continuationHandoffs)]

const checkpointRefsOf = (body: unknown): string[] => {
  const cursor = isRecord(body) && isRecord(body.sessionCursor) ? body.sessionCursor : {}
  return [...new Set(checkpointRecords(cursor).map(scope => scope.checkpointRef).filter(ref => typeof ref === 'string'))]
}

const retainedCheckpointRefs = (stateJson: string): string[] => checkpointRefsOf(decode(stateJson).body)

function clearRetainedUndoHistory(stateJson: string, checkpointRows: ReadonlyMap<string, StoredRecoveryNode>): RetainedUndoHistoryRewrite {
  const untouched = (outcome: 'untouched' | 'unreadable', blockedHost = false): RetainedUndoHistoryRewrite =>
    ({ outcome, blockedHost, stateJson, checkpoints: [] })
  const { body, encode } = decode(stateJson)
  if (!isRecord(body)) return untouched('unreadable')
  const versioned = Object.hasOwn(body, 'roomHistoryVersion')
  if (versioned && body.roomHistoryVersion !== 1 && body.roomHistoryVersion !== 2) return untouched('unreadable')
  if (!isRecord(body.sessionCursor)) return untouched('untouched')
  const cursor = body.sessionCursor
  const blockedHost = waitsOnBlockedHost(cursor)
  let changed = clearCursor(cursor, versioned ? 'undoHistory' : 'history')
  const checkpoints: CheckpointRewrite[] = []
  for (const scope of checkpointRecords(cursor)) {
    if (!versioned) {
      if (isRecord(scope.checkpoint)) changed = clearCursor(scope.checkpoint, 'history') || changed
      continue
    }
    const ref = scope.checkpointRef
    if (typeof ref !== 'string' || checkpoints.some(checkpoint => checkpoint.node_id === ref)) continue
    const row = checkpointRows.get(ref)
    if (!row || row.kind !== 'checkpoint' || row.checksum !== recoveryNodeChecksum(row.node_id, row.kind, row.body_json)) return untouched('unreadable', blockedHost)
    const checkpoint = parseRoomBody(row.body_json)
    if (!isRecord(checkpoint)) return untouched('unreadable', blockedHost)
    if (!clearCursor(checkpoint, 'undoHistory')) continue
    const bodyJson = encodeRoomBody(JSON.stringify(checkpoint))
    checkpoints.push({ node_id: ref, kind: row.kind, body_json: bodyJson, checksum: recoveryNodeChecksum(ref, row.kind, bodyJson), previousChecksum: row.checksum })
  }
  if (!changed && checkpoints.length === 0) return untouched('untouched', blockedHost)
  return { outcome: 'changed', blockedHost, stateJson: changed ? encode(JSON.stringify(body)) : stateJson, checkpoints }
}

export async function clearStoredUndoHistory(db: Pick<PostgresDatabase, 'prepare'>): Promise<RetainedUndoHistorySummary> {
  const summary: RetainedUndoHistorySummary = { rooms: 0, changed: 0, untouched: 0, unreadable: 0, blockedHost: 0, checkpointsRewritten: 0 }
  const rooms = await db.prepare('SELECT id, state_json FROM rooms WHERE state_json IS NOT NULL ORDER BY id FOR UPDATE')
    .all<{ id: string; state_json: string }>()
  const selectCheckpoints = db.prepare(`SELECT node_id, kind, body_json, checksum FROM room_recovery_nodes
    WHERE room_id = ? AND node_id = ANY(?::text[]) FOR UPDATE`)
  const updateCheckpoint = db.prepare(`UPDATE room_recovery_nodes SET body_json = ?, checksum = ?
    WHERE room_id = ? AND node_id = ? AND checksum = ?`)
  const updateRoom = db.prepare('UPDATE rooms SET state_json = ? WHERE id = ? AND state_json = ?')
  for (const room of rooms) {
    summary.rooms += 1
    let refs: string[]
    try { refs = retainedCheckpointRefs(room.state_json) } catch { refs = [] }
    const rows = refs.length > 0 ? await selectCheckpoints.all<StoredRecoveryNode>(room.id, refs) : []
    let rewrite: RetainedUndoHistoryRewrite
    try {
      rewrite = clearRetainedUndoHistory(room.state_json, new Map(rows.map(row => [row.node_id, row])))
    } catch {
      rewrite = { outcome: 'unreadable', blockedHost: false, stateJson: room.state_json, checkpoints: [] }
    }
    summary[rewrite.outcome] += 1
    if (rewrite.blockedHost) summary.blockedHost += 1
    if (rewrite.outcome !== 'changed') continue
    for (const checkpoint of rewrite.checkpoints) {
      const written = await updateCheckpoint.run(checkpoint.body_json, checkpoint.checksum, room.id, checkpoint.node_id, checkpoint.previousChecksum)
      if (written.changes !== 1) throw new Error(`Room ${room.id} checkpoint changed while clearing undo history`)
      summary.checkpointsRewritten += 1
    }
    if (rewrite.stateJson === room.state_json) continue
    const written = await updateRoom.run(rewrite.stateJson, room.id, room.state_json)
    if (written.changes !== 1) throw new Error(`Room ${room.id} changed while clearing undo history`)
  }
  return summary
}
