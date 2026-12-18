import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { migratePostgres } from '../database/migrations'
import type { PostgresDatabase } from '../database/postgres'
import type { GameSession } from '../game/authoritative-session'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { parseRoomBody } from '../game/persistence/room-body-codec'
import { RoomHistoryStore } from '../game/persistence/room-history-store'
import { reclaimUnreachableRecovery } from '../game/persistence/unreachable-recovery'
import { snapshotToRoom } from '../game/room'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import { createTestDatabase } from './_helpers/postgres'
import { finishProvisionalScope, provisionalScopeCommands, provisionalScopeSession } from './_helpers/provisional-scope-room'
import { undoAvailability } from './_helpers/session-assertions'

type StoredRow = Record<string, string | number | null>
type StoredRoom = { playerCount: number; stateJson: string; historyNodes: StoredRow[]; recoveryNodes: StoredRow[] }

const fixtureRooms = (file: string): Record<string, StoredRoom> =>
  (JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/${file}`, import.meta.url))).toString()) as { rooms: Record<string, StoredRoom> }).rooms
const ROOMS: Record<string, StoredRoom> = { ...fixtureRooms('legacy-undo-history.json.gz'), ...fixtureRooms('fallback-scope-room.json.gz') }
const UPDATED_AT = 1_765_400_000_000

let db: PostgresDatabase
const sessions: GameSession[] = []
beforeEach(async () => { db = await createTestDatabase() })
afterEach(async () => {
  sessions.splice(0).forEach(session => session.dispose())
  await db.close()
})

const insertRoom = async (id: string, room: StoredRoom, stateJson = room.stateJson) => {
  await db.prepare(`INSERT INTO rooms (id, state_json, max_players, status, version, created_at, updated_at, started_at)
    VALUES (?, ?, ?, 'playing', 7, ?, ?, ?)`).run(id, stateJson, room.playerCount, UPDATED_AT - 60_000, UPDATED_AT, UPDATED_AT - 60_000)
  for (const row of room.historyNodes) {
    await db.prepare(`INSERT INTO room_history_nodes (room_id, node_id, kind, previous_id, length, record_json, identity_json, checksum)
      VALUES (@roomId, @node_id, @kind, @previous_id, @length, @record_json, @identity_json, @checksum)`).run({ roomId: id, ...row })
  }
  for (const row of room.recoveryNodes) {
    await db.prepare(`INSERT INTO room_recovery_nodes (room_id, node_id, kind, body_json, checksum)
      VALUES (@roomId, @node_id, @kind, @body_json, @checksum)`).run({ roomId: id, ...row })
  }
}

const rerunMigration = async (version: number) => {
  await db.prepare('DELETE FROM postgres_schema_migrations WHERE version = ?').run(version)
  await migratePostgres(db)
}

const storedIds = async (id: string) => (await db.prepare('SELECT node_id FROM room_recovery_nodes WHERE room_id = ?')
  .all<{ node_id: string }>(id)).map(row => row.node_id).toSorted()
const stateJson = async (id: string) => (await db.prepare('SELECT state_json FROM rooms WHERE id = ?').get<{ state_json: string }>(id))!.state_json
const reachableIds = async (id: string) => (await new RoomHistoryStore(db).reachableRecovery(id, await stateJson(id)))?.toSorted() ?? null

const restoredSession = async (id: string) => {
  const room = snapshotToRoom((await new PostgresRoomPersistence(db).load(id))!)
  expect(room.snapshotRehydrationFailed ?? false).toBe(false)
  sessions.push(room.session)
  return room.session
}
const restoredView = async (id: string) => {
  const response = (await restoredSession(id)).getState()
  return JSON.parse(JSON.stringify({ response, undo: undoAvailability(response) })) as unknown
}
const saveOpenScopeRoom = async (id: string) => {
  const game = provisionalScopeSession()
  sessions.push(game)
  const persistence = new PostgresRoomPersistence(db)
  for (const command of provisionalScopeCommands(game)) {
    expect(command().ok).toBe(true)
    await persistence.save(id, serializeSessionSnapshot(game.state, game), { createdBy: null, maxPlayers: 2, customCardDbIds: [], status: 'playing', players: [] })
  }
  const body = parseRoomBody(await stateJson(id)) as { sessionCursor: { provisionalContinuationScopes: Array<{ checkpointRef: string }> } }
  const checkpointRef = body.sessionCursor.provisionalContinuationScopes[0]!.checkpointRef
  const checkpoint = await db.prepare('SELECT body_json FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').get<{ body_json: string }>(id, checkpointRef)
  return { checkpointRef, nested: (parseRoomBody(checkpoint!.body_json) as { undoHistory: string[] }).undoHistory }
}

describe('migration 56 deletes recovery records no stored snapshot reaches', () => {
  it('reclaims what migration 55 left behind and restores every retained room unchanged', async () => {
    const names = Object.keys(ROOMS)
    for (const name of names) await insertRoom(name, ROOMS[name]!)
    await rerunMigration(55)

    const reachable = Object.fromEntries(await Promise.all(names.map(async name => [name, await reachableIds(name)] as const)))
    const views = Object.fromEntries(await Promise.all(names.map(async name => [name, await restoredView(name)] as const)))
    const storedBefore = Object.fromEntries(await Promise.all(names.map(async name => [name, await storedIds(name)] as const)))
    for (const name of names) expect(reachable[name], name).not.toBeNull()
    expect(names.filter(name => storedBefore[name]!.length > reachable[name]!.length).length).toBeGreaterThan(0)
    expect(reachable['engine-blocked']!.length).toBeGreaterThan(0)
    expect(reachable['provisional-scope']!.length).toBeGreaterThan(0)

    await rerunMigration(56)

    for (const name of names) {
      expect(await storedIds(name), name).toEqual(reachable[name])
      expect(await restoredView(name), name).toEqual(views[name])
    }
    expect(await db.transaction(() => reclaimUnreachableRecovery(db))()).toEqual({
      rooms: names.filter(name => reachable[name]!.length > 0).length, reclaimedRooms: 0, keptRooms: 0, reclaimedRecords: 0,
    })
  })

  it('keeps the undo records an open scope checkpoint lists in a room the current release wrote', async () => {
    const { nested } = await saveOpenScopeRoom('open-scope')
    expect(nested).toHaveLength(2)
    const reachable = await reachableIds('open-scope')
    expect(reachable).toEqual(expect.arrayContaining(nested))
    expect((await storedIds('open-scope')).length).toBeGreaterThan(reachable!.length)
    const view = await restoredView('open-scope')

    await rerunMigration(56)

    expect(await storedIds('open-scope')).toEqual(reachable)
    expect(await restoredView('open-scope')).toEqual(view)
    finishProvisionalScope(await restoredSession('open-scope'))
  })

  it.each([
    ['a missing undo record its checkpoint lists', async (id: string, { nested }: { nested: string[] }) => {
      await db.prepare('DELETE FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').run(id, nested[0])
    }],
    ['an unparsable checkpoint body', async (id: string, { checkpointRef }: { checkpointRef: string }) => {
      await db.prepare(`UPDATE room_recovery_nodes SET body_json = '{"roomBodyEncoding":"gzip-base64-v1","data":"broken"}' WHERE room_id = ? AND node_id = ?`).run(id, checkpointRef)
    }],
    ['a malformed undo history', async (id: string) => {
      const body = parseRoomBody(await stateJson(id)) as { sessionCursor: { undoHistory: unknown[] } }
      body.sessionCursor.undoHistory = [null]
      await db.prepare('UPDATE rooms SET state_json = ? WHERE id = ?').run(JSON.stringify(body), id)
    }],
  ])('keeps every record of a room with %s', async (_, breakRoom) => {
    const saved = await saveOpenScopeRoom('broken')
    await breakRoom('broken', saved)
    const stored = await storedIds('broken')
    await expect(new PostgresRoomPersistence(db).load('broken')).rejects.toThrow()

    expect(await db.transaction(() => reclaimUnreachableRecovery(db))()).toEqual({ rooms: 1, reclaimedRooms: 0, keptRooms: 1, reclaimedRecords: 0 })
    expect(await storedIds('broken')).toEqual(stored)
  })

  it('keeps every record of a room it cannot read or whose references are incomplete', async () => {
    const scope = ROOMS['provisional-scope']!
    await insertRoom('readable', scope)
    await insertRoom('incomplete', scope)
    await insertRoom('unreadable', scope, '{broken')
    await rerunMigration(55)
    const [checkpointRef] = (parseRoomBody(await stateJson('incomplete')) as { sessionCursor: { provisionalContinuationScopes: Array<{ checkpointRef: string }> } })
      .sessionCursor.provisionalContinuationScopes.map(entry => entry.checkpointRef)
    await db.prepare('DELETE FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').run('incomplete', checkpointRef)
    const incomplete = await storedIds('incomplete')
    const unreadable = await storedIds('unreadable')
    const readable = await reachableIds('readable')
    expect(await storedIds('readable')).not.toEqual(readable)

    expect(await db.transaction(() => reclaimUnreachableRecovery(db))()).toEqual({
      rooms: 3, reclaimedRooms: 1, keptRooms: 2, reclaimedRecords: scope.recoveryNodes.length - readable!.length,
    })
    expect(await storedIds('readable')).toEqual(readable)
    expect(await storedIds('incomplete')).toEqual(incomplete)
    expect(await storedIds('unreadable')).toEqual(unreadable)
  })
})
