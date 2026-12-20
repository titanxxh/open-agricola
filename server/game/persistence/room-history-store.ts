import { applyReplayDelta, createReplayDelta, frameHash, type JsonValue, type ReplayDeltaOperation } from '../replay-codec'
import { createHash } from 'node:crypto'
import type { PostgresDatabase as Database } from '../../database/postgres'
import { historyBranch, materializeHistoryBranch, recoveryRecordId, registerRecoveryRecordId, registerRestoredHistoryNode, historyStreamKeys, type HistoryNode, type HistoryRecordIdentity, type HistoryStreamKind } from '../../../shared/session/history-streams'
import type { PersistedSessionSnapshot } from '../../../shared/session/serialization'
import type { HistoryEntry, SessionPrivateCursor, SessionCommandCheckpoint } from '../../../shared/session/session-core'
import type { GameState } from '../../../shared/contract/types'
import { encodeRoomBody, parseRoomBody } from './room-body-codec'

type Reference = { kind: HistoryStreamKind; head: string | null; length: number; branch: string }
type StoredState = Record<string, unknown> & { historyStreams: Reference[] }
type CheckpointField = 'provisionalContinuationScopes' | 'undoContinuationScopes' | 'continuationHandoffs'
type StoredCursor = Omit<SessionPrivateCursor, 'history' | CheckpointField> & { undoHistory?: string[] } & {
  [K in CheckpointField]?: Array<Omit<NonNullable<SessionPrivateCursor[K]>[number], 'checkpoint'> & { checkpointRef: string }>
}
type StoredSnapshot = { state: StoredState; rawFrameHash: string; sessionCursor: StoredCursor } & (
  | { roomHistoryVersion: 1; frameWithoutStreams: StoredState }
  | { roomHistoryVersion: 2; frameDelta: ReplayDeltaOperation[] }
)
type NodeRow = { node_id: string; kind: HistoryStreamKind; previous_id: string | null; length: number; record_json: string; identity_json: string; checksum: string }
type RecoveryRow = { node_id: string; kind: string; body_json: string; checksum: string }
export type RecoveryNode = { id: string; kind: 'undo'; json: string } | { id: string; kind: 'checkpoint'; json: string; undoIds: readonly string[] }
export type PackedRoomSnapshot = { writtenBytes?: { history_nodes: number; recovery_nodes: number }; json: string; nodes: HistoryNode[]; recoveryNodes: RecoveryNode[]; recoveryIds: string[] }
export class RoomHistoryCorruptionError extends Error {}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
const checkpointFields = ['provisionalContinuationScopes', 'undoContinuationScopes', 'continuationHandoffs'] as const
const referencedRecoveryIds = (body: unknown): string[] => {
  if (!isRecord(body) || !Object.hasOwn(body, 'roomHistoryVersion') || !isRecord(body.sessionCursor)) return []
  const cursor = body.sessionCursor
  const ids = isStringArray(cursor.undoHistory) ? [...cursor.undoHistory] : []
  for (const field of checkpointFields) {
    const scopes = cursor[field]
    if (Array.isArray(scopes)) for (const scope of scopes) if (isRecord(scope) && typeof scope.checkpointRef === 'string') ids.push(scope.checkpointRef)
  }
  return [...new Set(ids)]
}
const checkpointUndoIds = (bodyJson: string): string[] => {
  try {
    const body = parseRoomBody(bodyJson)
    return isRecord(body) && isStringArray(body.undoHistory) ? body.undoHistory : []
  } catch { return [] }
}
export const readStoredRoomState = (json: string): Record<string, unknown> | null => {
  const body = parseRoomBody(json)
  return isRecord(body) && isRecord(body.state) ? body.state : null
}
const isReference = (value: unknown): value is Reference => isRecord(value) && typeof value.kind === 'string' && typeof value.branch === 'string'
  && typeof value.length === 'number' && (value.head === null || typeof value.head === 'string')
const isStoredState = (value: unknown): value is StoredState => isRecord(value) && Array.isArray(value.historyStreams) && value.historyStreams.every(isReference)
const validScopes = (value: unknown) => value === undefined || (Array.isArray(value) &&
  value.every(scope => isRecord(scope) && typeof scope.checkpointRef === 'string'))
const isStoredCursor = (value: unknown): value is StoredCursor => isRecord(value)
  && (value.undoHistory === undefined || isStringArray(value.undoHistory))
  && validScopes(value.provisionalContinuationScopes) && validScopes(value.undoContinuationScopes) && validScopes(value.continuationHandoffs)
const isDeltaOperation = (value: unknown): value is ReplayDeltaOperation => isRecord(value) && typeof value.path === 'string'
  && (value.op === 'remove' || ((value.op === 'add' || value.op === 'replace') && Object.hasOwn(value, 'value')))
const isStoredSnapshot = (value: Record<string, unknown>): value is StoredSnapshot => isStoredState(value.state)
  && typeof value.rawFrameHash === 'string' && isStoredCursor(value.sessionCursor)
  && (value.roomHistoryVersion === 1
    ? isStoredState(value.frameWithoutStreams)
    : Array.isArray(value.frameDelta) && value.frameDelta.every(isDeltaOperation))
const checksum = (row: Omit<NodeRow, 'checksum'> | { node_id: string; kind: string; body_json: string }): string => createHash('sha256').update(JSON.stringify(row)).digest('hex')
export const recoveryNodeChecksum = (nodeId: string, kind: string, bodyJson: string): string => checksum({ node_id: nodeId, kind, body_json: bodyJson })

export const ROOM_HISTORY_SCHEMA = `CREATE TABLE room_history_nodes (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL, kind TEXT NOT NULL, previous_id TEXT,
  length INTEGER NOT NULL, record_json TEXT NOT NULL, identity_json TEXT NOT NULL,
  checksum TEXT NOT NULL, PRIMARY KEY (room_id, node_id)
);`
export const ROOM_RECOVERY_SCHEMA = `CREATE TABLE room_recovery_nodes (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL, kind TEXT NOT NULL, body_json TEXT NOT NULL,
  checksum TEXT NOT NULL, PRIMARY KEY (room_id, node_id)
);`

const HISTORY_BATCH_ROWS = 128
const HISTORY_BATCH_JSON_BYTES = 256 * 1024

export class RoomHistoryStore {
  private readonly db: Pick<Database, 'prepare'>
  private readonly select
  private readonly insertRecovery
  private readonly selectRecovery
  private readonly reclaimRecovery
  private readonly selectMany
  private readonly selectRecoveryMany
  private readonly durable = new Map<string, Set<string>>()
  private readonly durableRecovery = new Map<string, Map<string, readonly string[]>>()
  constructor(db: Pick<Database, 'prepare'>) {
    this.db = db
    this.select = db.prepare('SELECT node_id, kind, previous_id, length, record_json, identity_json, checksum FROM room_history_nodes WHERE room_id = ?')
    this.insertRecovery = db.prepare(`INSERT INTO room_recovery_nodes (room_id, node_id, kind, body_json, checksum)
      VALUES (@roomId, @node_id, @kind, @body_json, @checksum) ON CONFLICT(room_id, node_id) DO NOTHING`)
    this.selectRecovery = db.prepare('SELECT node_id, kind, body_json, checksum FROM room_recovery_nodes WHERE room_id = ? AND node_id = ANY(?::text[])')
    this.reclaimRecovery = db.prepare(`WITH reclaimed AS (
        DELETE FROM room_recovery_nodes WHERE room_id = @roomId AND NOT (node_id = ANY(@ids::text[])) RETURNING node_id
      )
      SELECT (SELECT count(*)::integer FROM room_recovery_nodes WHERE room_id = @roomId AND node_id = ANY(@ids::text[])) AS present,
        (SELECT count(*)::integer FROM reclaimed) AS reclaimed`)
    this.selectMany = db.prepare('SELECT room_id, node_id, kind, previous_id, length, record_json, identity_json, checksum FROM room_history_nodes WHERE room_id = ANY(?::text[])')
    this.selectRecoveryMany = db.prepare('SELECT room_id, node_id, kind, body_json, checksum FROM room_recovery_nodes WHERE room_id = ANY(?::text[])')
  }
  prepare(roomId: string, snapshot: PersistedSessionSnapshot, expectedFrameHash?: string): PackedRoomSnapshot {
    if (!('state' in snapshot)) return { json: JSON.stringify(snapshot), nodes: [], recoveryNodes: [], recoveryIds: [] }
    const nodes: HistoryNode[] = []
    const recoveryNodes: RecoveryNode[] = []
    const known = this.durable.get(roomId) ?? new Set<string>()
    const knownRecovery = this.durableRecovery.get(roomId) ?? new Map<string, readonly string[]>()
    const pending = new Set<string>()
    const pendingRecovery = new Map<string, readonly string[]>()
    const reachable = new Set<string>()
    const packState = (state: Pick<GameState, 'log' | 'events' | 'publicEventArchive' | 'players'>): StoredState => {
      const references: Reference[] = []
      for (const kind of historyStreamKeys) {
        const values = state[kind]
        if (!Array.isArray(values)) continue
        const branch = historyBranch(values, kind, state)
        references.push({ kind, head: branch.head?.id ?? null, length: branch.length, branch: `${kind}:${branch.head?.id ?? 'empty'}` })
        const chain: HistoryNode[] = []
        for (let node = branch.head; node && !known.has(node.id) && !pending.has(node.id); node = node.previous) {
          chain.push(node)
          pending.add(node.id)
        }
        nodes.push(...chain.reverse())
      }
      const { log: _log, events: _events, publicEventArchive: _archive, ...body } = state
      return { ...body, historyStreams: references }
    }
    const packUndo = (entry: HistoryEntry): string => {
      const id = recoveryRecordId(entry)
      reachable.add(id)
      if (!knownRecovery.has(id) && !pendingRecovery.has(id)) {
        pendingRecovery.set(id, [])
        recoveryNodes.push({ id, kind: 'undo', json: encodeRoomBody(JSON.stringify({ ...entry, state: packState(entry.state) })) })
      }
      return id
    }
    const packCheckpoint = (checkpoint: SessionCommandCheckpoint): string => {
      const id = recoveryRecordId(checkpoint)
      reachable.add(id)
      let undoIds = knownRecovery.get(id) ?? pendingRecovery.get(id)
      if (!undoIds) {
        const { state, history, ...body } = checkpoint
        const packedState = packState(state)
        const packedUndoIds = history.map(packUndo)
        pendingRecovery.set(id, packedUndoIds)
        recoveryNodes.push({ id, kind: 'checkpoint', json: encodeRoomBody(JSON.stringify({ ...body, state: packedState, undoHistory: packedUndoIds })), undoIds: packedUndoIds })
        undoIds = packedUndoIds
      }
      undoIds.forEach(undoId => reachable.add(undoId))
      return id
    }
    const packScope = <T extends { checkpoint: SessionCommandCheckpoint }>({ checkpoint, ...scope }: T) => ({ ...scope, checkpointRef: packCheckpoint(checkpoint) })
    const { history = [], provisionalContinuationScopes, undoContinuationScopes, continuationHandoffs, ...runtime } = snapshot.sessionCursor
    const state = packState(snapshot.state)
    const frame = packState(snapshot.frame)
    const frameDelta = createReplayDelta(state as JsonValue, frame as JsonValue)
    const stored: StoredSnapshot = { roomHistoryVersion: 2, state, frameDelta, rawFrameHash: expectedFrameHash ?? frameHash(snapshot.frame), sessionCursor: {
      ...runtime,
      ...('history' in snapshot.sessionCursor ? { undoHistory: history.map(packUndo) } : {}),
      ...(provisionalContinuationScopes ? { provisionalContinuationScopes: provisionalContinuationScopes.map(packScope) } : {}),
      ...(undoContinuationScopes ? { undoContinuationScopes: undoContinuationScopes.map(packScope) } : {}),
      ...(continuationHandoffs ? { continuationHandoffs: continuationHandoffs.map(packScope) } : {}),
    } }

    const lastFrame = snapshot.sessionCursor.engineStackCursor?.frames.at(-1)
    const queryFields = {
      state: {
        phase: snapshot.state.phase,
        gameOver: snapshot.state.gameOver,
        currentPlayerIndex: snapshot.state.currentPlayerIndex,
      },
      lobbyJson: snapshot.state.phase === 'playing' ? JSON.stringify({ state: {
        phase: snapshot.state.phase,
        round: snapshot.state.round,
        cardEdition: snapshot.state.cardEdition,
        enableParentCards: snapshot.state.enableParentCards,
        enableThroughTheSeasons: snapshot.state.enableThroughTheSeasons,
        enableFarmersOfTheMoor: snapshot.state.enableFarmersOfTheMoor,
        enableIrrigation: snapshot.state.enableIrrigation,
        enableCommunityDeck: snapshot.state.enableCommunityDeck,
        players: snapshot.state.players.map(({ name, nameIsDefault, color }) => ({ name, nameIsDefault, color })),
        ...(snapshot.state.team ? { team: { configuration: snapshot.state.team.configuration } } : {}),
      } }) : undefined,
      sessionCursor: {
        engineStackCursor: {
          frames: lastFrame ? [{ ownerPlayerIndex: lastFrame.ownerPlayerIndex }] : [],
        },
      },
    }
    return { json: encodeRoomBody(JSON.stringify(stored), queryFields), nodes, recoveryNodes, recoveryIds: [...reachable] }
  }
  private async writeHistory(roomId: string, nodes: HistoryNode[]): Promise<number> {
    const values: Array<string | number | null> = []
    const tuples: string[] = []
    let batchBytes = 0
    let writtenBytes = 0
    const flush = async () => {
      const inserted = await this.db.prepare(`INSERT INTO room_history_nodes
        (room_id, node_id, kind, previous_id, length, record_json, identity_json, checksum)
        VALUES ${tuples.join(',')}
        ON CONFLICT(room_id, node_id) DO NOTHING
        RETURNING octet_length(record_json) + octet_length(identity_json) AS bytes`).all<{ bytes: number }>(...values)
      for (const row of inserted) writtenBytes += row.bytes
      values.length = 0
      tuples.length = 0
      batchBytes = 0
    }
    for (const node of nodes) {
      const row = {
        node_id: node.id, kind: node.kind, previous_id: node.previous?.id ?? null, length: node.length,
        record_json: JSON.stringify(node.value),
        identity_json: JSON.stringify({ ...node.identity, continuationId: node.continuationId }),
      }
      const size = Buffer.byteLength(row.record_json) + Buffer.byteLength(row.identity_json)
      if (tuples.length && (tuples.length >= HISTORY_BATCH_ROWS || batchBytes + size > HISTORY_BATCH_JSON_BYTES)) await flush()
      tuples.push('(?, ?, ?, ?, ?, ?, ?, ?)')
      values.push(roomId, row.node_id, row.kind, row.previous_id, row.length, row.record_json, row.identity_json, checksum(row))
      batchBytes += size
    }
    if (tuples.length) await flush()
    return writtenBytes
  }
  async write(roomId: string, nodes: HistoryNode[], recoveryNodes: RecoveryNode[] = []): Promise<{ history_nodes: number; recovery_nodes: number }> {
    const bytes = { history_nodes: nodes.length ? await this.writeHistory(roomId, nodes) : 0, recovery_nodes: 0 }
    for (const node of recoveryNodes) {
      const row = { node_id: node.id, kind: node.kind, body_json: node.json }
      const result = await this.insertRecovery.run({ roomId, ...row, checksum: checksum(row) })
      if (result.changes) bytes.recovery_nodes += Buffer.byteLength(row.body_json)
    }
    return bytes
  }
  async reclaim(roomId: string, recoveryIds: readonly string[]): Promise<number> {
    const ids = [...new Set(recoveryIds)]
    const result = await this.reclaimRecovery.get<{ present: number; reclaimed: number }>({ roomId, ids })
    if (!result || result.present !== ids.length) {
      throw new Error(`Room ${roomId} is missing ${ids.length - (result?.present ?? 0)} reachable recovery records`)
    }
    return result.reclaimed
  }
  async reachableRecovery(roomId: string, json: string): Promise<string[] | null> {
    let body: unknown
    try { body = parseRoomBody(json) } catch { return null }
    if (!isRecord(body) || !Object.hasOwn(body, 'roomHistoryVersion')) return null
    const [nodes, recovery] = await Promise.all([
      this.select.all<NodeRow>(roomId),
      this.selectReferencedRecovery(roomId, body),
    ])
    try {
      this.restoreRecords(roomId, body, new Map(nodes.map(row => [row.node_id, row])), recovery)
    } catch (error) {
      if (error instanceof RoomHistoryCorruptionError) return null
      throw error
    }
    return [...recovery.keys()]
  }
  accept(roomId: string, nodes: HistoryNode[], recoveryNodes: RecoveryNode[] = []): void {
    const known = this.durable.get(roomId) ?? new Set<string>()
    nodes.forEach(node => known.add(node.id))
    this.durable.set(roomId, known)
    const knownRecovery = this.durableRecovery.get(roomId) ?? new Map<string, readonly string[]>()
    recoveryNodes.forEach(node => knownRecovery.set(node.id, node.kind === 'checkpoint' ? node.undoIds : []))
    this.durableRecovery.set(roomId, knownRecovery)
  }
  acceptReclaimed(roomId: string, packed: PackedRoomSnapshot): void {
    this.accept(roomId, packed.nodes, packed.recoveryNodes)
    const knownRecovery = this.durableRecovery.get(roomId)!
    const reachable = new Map<string, readonly string[]>()
    for (const id of packed.recoveryIds) {
      const undoIds = knownRecovery.get(id)
      if (undoIds) reachable.set(id, undoIds)
    }
    this.durableRecovery.set(roomId, reachable)
  }
  discardRecovery(roomId: string): void { this.durableRecovery.delete(roomId) }
  forget(roomId: string): void {
    this.durable.delete(roomId)
    this.durableRecovery.delete(roomId)
  }
  async restore(roomId: string, json: string): Promise<PersistedSessionSnapshot> {
    const body = this.readBody(roomId, json)
    const [nodes, recovery] = await Promise.all([
      this.select.all<NodeRow>(roomId),
      this.selectReferencedRecovery(roomId, body),
    ])
    return this.restoreRecords(roomId, body, new Map(nodes.map(row => [row.node_id, row])), recovery)
  }
  private async selectReferencedRecovery(roomId: string, body: unknown): Promise<Map<string, RecoveryRow>> {
    const rows = new Map<string, RecoveryRow>()
    let ids = referencedRecoveryIds(body)
    while (ids.length) {
      for (const row of await this.selectRecovery.all<RecoveryRow>(roomId, ids)) rows.set(row.node_id, row)
      ids = [...new Set(ids.flatMap(id => {
        const row = rows.get(id)
        return row?.kind === 'checkpoint' ? checkpointUndoIds(row.body_json) : []
      }))].filter(id => !rows.has(id))
    }
    return rows
  }
  async restoreMany(roomIds: string[]): Promise<(roomId: string, json: string) => PersistedSessionSnapshot> {
    const nodes = new Map<string, Map<string, NodeRow>>()
    const recovery = new Map<string, Map<string, RecoveryRow>>()
    if (roomIds.length) {
      const [historyRows, recoveryRows] = await Promise.all([
        this.selectMany.all<NodeRow & { room_id: string }>(roomIds),
        this.selectRecoveryMany.all<RecoveryRow & { room_id: string }>(roomIds),
      ])
      for (const { room_id, ...row } of historyRows) {
        const group = nodes.get(room_id) ?? new Map()
        group.set(row.node_id, row)
        nodes.set(room_id, group)
      }
      for (const { room_id, ...row } of recoveryRows) {
        const group = recovery.get(room_id) ?? new Map()
        group.set(row.node_id, row)
        recovery.set(room_id, group)
      }
    }
    return (roomId, json) => this.restoreRecords(roomId, this.readBody(roomId, json), nodes.get(roomId) ?? new Map(), recovery.get(roomId) ?? new Map())
  }
  private readBody(roomId: string, json: string): unknown {
    try {
      return parseRoomBody(json)
    } catch (error) {
      throw new RoomHistoryCorruptionError(`Invalid Room recovery for ${roomId}`, { cause: error })
    }
  }
  private restoreRecords(roomId: string, stored: unknown, nodes: Map<string, NodeRow>, recovery: Map<string, RecoveryRow>): PersistedSessionSnapshot {
    try {
      return this.decodeRecords(roomId, stored, nodes, recovery)
    } catch (error) {
      if (error instanceof RoomHistoryCorruptionError) throw error
      throw new RoomHistoryCorruptionError(`Invalid Room recovery for ${roomId}`, { cause: error })
    }
  }
  private decodeRecords(roomId: string, stored: unknown, nodes: Map<string, NodeRow>, recovery: Map<string, RecoveryRow>): PersistedSessionSnapshot {
    if (!isRecord(stored)) throw new RoomHistoryCorruptionError(`Invalid Room body for ${roomId}`)
    if (!('roomHistoryVersion' in stored)) return stored as PersistedSessionSnapshot
    if (stored.roomHistoryVersion !== 1 && stored.roomHistoryVersion !== 2) throw new RoomHistoryCorruptionError(`Unsupported Room history for ${roomId}`)
    if (!isStoredSnapshot(stored)) throw new RoomHistoryCorruptionError(`Invalid Room history envelope for ${roomId}`)
    const cache = new Map<string, HistoryNode>()
    const restoredRecovery: RecoveryNode[] = []
    const restoreState = (body: StoredState): PersistedSessionSnapshot['state'] => {
      const state = { ...body } as unknown as GameState & { historyStreams?: Reference[] }
      if (!Array.isArray(body.historyStreams)) throw new RoomHistoryCorruptionError(`Missing Room history references for ${roomId}`)
      if (Array.isArray(body.players) && body.players.length > 0 && body.historyStreams.length !== 3) throw new RoomHistoryCorruptionError(`Incomplete Room history for ${roomId}`)
      const kinds = new Set<HistoryStreamKind>()
      for (const reference of body.historyStreams) {
        if (kinds.has(reference.kind) || !historyStreamKeys.includes(reference.kind) || reference.branch !== `${reference.kind}:${reference.head ?? 'empty'}` || !Number.isSafeInteger(reference.length) || reference.length < 0) throw new RoomHistoryCorruptionError(`Invalid Room history branch for ${roomId}`)
        kinds.add(reference.kind)
        let node = reference.head ? cache.get(reference.head) : undefined
        if (reference.head && !node) {
          const chain: NodeRow[] = []
          const seen = new Set<string>()
          let id: string | null = reference.head
          while (id && !cache.has(id)) {
            if (seen.has(id)) throw new RoomHistoryCorruptionError(`Cyclic Room history for ${roomId}`)
            seen.add(id)
            const row = nodes.get(id)
            if (!row) throw new RoomHistoryCorruptionError(`Missing Room history ${roomId}/${id}`)
            const { checksum: saved, ...raw } = row
            if (row.kind !== reference.kind || checksum(raw) !== saved) throw new RoomHistoryCorruptionError(`Corrupt Room history ${roomId}/${id}`)
            chain.push(row)
            id = row.previous_id
          }
          let previous = id ? cache.get(id)! : null
          for (const row of chain.reverse()) {
            if ((previous && previous.kind !== row.kind) || row.length !== (previous?.length ?? 0) + 1) throw new RoomHistoryCorruptionError(`Mismatched Room history length for ${roomId}`)
            const { continuationId, ...identity } = JSON.parse(row.identity_json) as HistoryRecordIdentity & { continuationId?: string }
            if (continuationId !== undefined && (typeof continuationId !== 'string' || !continuationId)) throw new RoomHistoryCorruptionError(`Invalid Room history continuation for ${roomId}`)
            const restored: HistoryNode = { id: row.node_id, kind: row.kind, previous, length: row.length, value: JSON.parse(row.record_json) as object, identity, continuationId }
            registerRestoredHistoryNode(restored)
            cache.set(restored.id, restored)
            previous = restored
          }
          node = cache.get(reference.head)
        }
        if ((node?.length ?? 0) !== reference.length || (node && node.kind !== reference.kind)) throw new RoomHistoryCorruptionError(`Mismatched Room history reference for ${roomId}`)
        state[reference.kind] = materializeHistoryBranch({ kind: reference.kind, head: node ?? null, length: reference.length }) as never
      }
      delete state.historyStreams
      return state as PersistedSessionSnapshot['state']
    }
    const undoCache = new Map<string, HistoryEntry>()
    const restoreUndo = (id: string): HistoryEntry => {
      const cached = undoCache.get(id)
      if (cached) return cached
      const row = recovery.get(id)
      if (!row || row.kind !== 'undo' || row.checksum !== checksum({ node_id: id, kind: row.kind, body_json: row.body_json })) throw new RoomHistoryCorruptionError(`Missing or corrupt Room undo ${roomId}/${id}`)
      const body = parseRoomBody(row.body_json)
      if (!isRecord(body) || !isStoredState(body.state)) throw new RoomHistoryCorruptionError(`Invalid Room undo ${roomId}/${id}`)
      const entry = { ...body, state: restoreState(body.state) } as HistoryEntry
      registerRecoveryRecordId(entry, id)
      undoCache.set(id, entry)
      restoredRecovery.push({ id, kind: 'undo', json: row.body_json })
      return entry
    }
    const checkpointCache = new Map<string, SessionCommandCheckpoint>()
    const restoreCheckpoint = (id: string): SessionCommandCheckpoint => {
      const cached = checkpointCache.get(id)
      if (cached) return cached
      const row = recovery.get(id)
      if (!row || row.kind !== 'checkpoint' || row.checksum !== checksum({ node_id: id, kind: row.kind, body_json: row.body_json })) throw new RoomHistoryCorruptionError(`Missing or corrupt Room checkpoint ${roomId}/${id}`)
      const parsed = parseRoomBody(row.body_json)
      if (!isRecord(parsed) || !isStoredState(parsed.state) || !isStringArray(parsed.undoHistory)) throw new RoomHistoryCorruptionError(`Invalid Room checkpoint ${roomId}/${id}`)
      const { state, undoHistory, ...body } = parsed
      const checkpoint = { ...body, state: restoreState(state), history: undoHistory.map(restoreUndo) } as SessionCommandCheckpoint
      registerRecoveryRecordId(checkpoint, id)
      checkpointCache.set(id, checkpoint)
      restoredRecovery.push({ id, kind: 'checkpoint', json: row.body_json, undoIds: undoHistory })
      return checkpoint
    }
    const restoreScope = <T extends { checkpointRef: string }>({ checkpointRef, ...scope }: T) => ({ ...scope, checkpoint: restoreCheckpoint(checkpointRef) })
    const { undoHistory, provisionalContinuationScopes, undoContinuationScopes, continuationHandoffs, ...runtime } = stored.sessionCursor
    const frameBody = stored.roomHistoryVersion === 1
      ? stored.frameWithoutStreams
      : applyReplayDelta(stored.state as JsonValue, stored.frameDelta)
    if (!isStoredState(frameBody)) throw new RoomHistoryCorruptionError(`Invalid Room Frame for ${roomId}`)
    const frame = restoreState(frameBody) as unknown as PersistedSessionSnapshot['frame']
    if (frameHash(frame) !== stored.rawFrameHash) throw new RoomHistoryCorruptionError(`Room Frame hash mismatch for ${roomId}`)
    const snapshot = { state: restoreState(stored.state), frame, sessionCursor: {
      ...runtime,
      ...(undoHistory ? { history: undoHistory.map(restoreUndo) } : {}),
      ...(provisionalContinuationScopes ? { provisionalContinuationScopes: provisionalContinuationScopes.map(restoreScope) } : {}),
      ...(undoContinuationScopes ? { undoContinuationScopes: undoContinuationScopes.map(restoreScope) } : {}),
      ...(continuationHandoffs ? { continuationHandoffs: continuationHandoffs.map(restoreScope) } : {}),
    } as SessionPrivateCursor }

    this.durableRecovery.delete(roomId)
    this.accept(roomId, [...cache.values()], restoredRecovery)
    return snapshot
  }
}
