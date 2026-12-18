import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase } from '../../../__tests__/_helpers/postgres'
import { finishProvisionalScope, provisionalScopeCommands, provisionalScopeSession, waitOf } from '../../../__tests__/_helpers/provisional-scope-room'
import type { PostgresDatabase } from '../../../database/postgres'
import { rehydrateState, serializeSessionSnapshot, type PersistedSessionSnapshot } from '../../../../shared/session/serialization'
import { GameSession } from '../../authoritative-session'
import { CommandStore } from '../../command-store'
import { RoomCommitter, replayIntentFromCommand, type RoomCommitScheduler } from '../../room-committer'
import type { Room } from '../../room'
import { PostgresRoomPersistence } from '../postgres-adapter'
import { parseRoomBody } from '../room-body-codec'
import { RoomHistoryStore } from '../room-history-store'
import type { RoomMeta } from '../room-persistence'

const intent = replayIntentFromCommand({ type: 'action', spaceId: 'house-redevelopment', requestId: 'reclaim-test' })!
const meta: RoomMeta = { createdBy: null, maxPlayers: 2, customCardDbIds: [], status: 'playing', players: [] }

const fakeScheduler = () => {
  const tasks: Array<{ callback: () => void | Promise<void>; delay: number }> = []
  const scheduler: RoomCommitScheduler = {
    setTimeout(callback, delay) {
      const task = { callback, delay }
      tasks.push(task)
      return task
    },
    clearTimeout(handle) {
      const index = tasks.indexOf(handle as (typeof tasks)[number])
      if (index >= 0) tasks.splice(index, 1)
    },
  }
  return { scheduler, tasks }
}

describe('Room recovery records live only while the committed snapshot reaches them', () => {
  let db: PostgresDatabase
  let game: GameSession
  let room: Room
  const sessions: GameSession[] = []

  beforeEach(async () => {
    db = await createTestDatabase()
    game = provisionalScopeSession()
    room = {
      id: 'room-reclaim', session: game, players: [], seatOwners: [], maxPlayers: 2, version: 0,
      status: 'playing', replayRecording: true, replayViewerBuildId: 'viewer-1', replayGameBuildId: 'game-1', startedAt: 100,
    }
  })

  afterEach(async () => {
    game.dispose()
    sessions.splice(0).forEach(session => session.dispose())
    await db.close()
  })

  const committer = (scheduler?: RoomCommitScheduler, persistence = new PostgresRoomPersistence(db)) => new RoomCommitter({
    persistence, viewerBuildId: 'viewer-1', gameBuildId: 'game-1', viewerBuildExists: () => true, scheduler, now: () => 1_000,
  })
  const storedIds = async () => (await db.prepare('SELECT node_id FROM room_recovery_nodes WHERE room_id = ?')
    .all<{ node_id: string }>(room.id)).map(row => row.node_id).toSorted()
  const stateJson = async () => (await db.prepare('SELECT state_json FROM rooms WHERE id = ?').get<{ state_json: string }>(room.id))!.state_json
  const reachableIds = async () => (await new RoomHistoryStore(db).reachableRecovery(room.id, await stateJson()))!.toSorted()
  const checkpointUndoIds = async () => {
    const rows = await db.prepare("SELECT body_json FROM room_recovery_nodes WHERE room_id = ? AND kind = 'checkpoint'").all<{ body_json: string }>(room.id)
    return rows.flatMap(row => (parseRoomBody(row.body_json) as { undoHistory: string[] }).undoHistory)
  }
  const copyRow = async (from: string, to: string) => db.prepare(`INSERT INTO room_recovery_nodes (room_id, node_id, kind, body_json, checksum)
    SELECT room_id, ?, kind, body_json, checksum FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?`).run(to, room.id, from)
  const reload = async (persistence = new PostgresRoomPersistence(db)) => {
    const snapshot = await persistence.load(room.id)
    const restored = new GameSession(rehydrateState(snapshot!.serialized!))
    sessions.push(restored)
    return restored
  }

  it('deletes the undo records a seat change seals and keeps the ones a stored checkpoint still lists', async () => {
    const commits = committer()
    try {
      expect(await commits.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed', stepNo: 0 })
      const [action, choice, select, confirm] = provisionalScopeCommands(game)
      for (const command of [action!, choice!, select!]) {
        expect(await commits.commit(room, command(), intent, 0)).toMatchObject({ kind: 'committed' })
        expect(await storedIds()).toEqual(await reachableIds())
      }
      const nested = await checkpointUndoIds()
      expect(nested).toHaveLength(2)
      expect(await storedIds()).toHaveLength(4)

      expect(await commits.commit(room, confirm!(), intent, 0)).toMatchObject({ kind: 'committed' })
      waitOf(game.getState(), 1, 'choice')
      const afterSwitch = await storedIds()
      expect(afterSwitch).toEqual(await reachableIds())
      expect(afterSwitch).toHaveLength(3)
      expect(afterSwitch).toEqual(expect.arrayContaining(nested))

      const restored = await reload()
      expect(restored.getState()).toEqual(game.getState())
      finishProvisionalScope(restored)
    } finally { commits.shutdown() }
  })

  it('deletes the entry an undo pops and the records an earlier release left unreachable', async () => {
    const commits = committer()
    try {
      expect(await commits.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed', stepNo: 0 })
      const [action, choice] = provisionalScopeCommands(game)
      for (const command of [action!, choice!]) expect(await commits.commit(room, command(), intent, 0)).toMatchObject({ kind: 'committed' })
      const [first] = await storedIds()
      await copyRow(first!, 'left-by-previous-release')
      expect(await storedIds()).toHaveLength(3)

      const undone = game.undoStep()
      expect(undone.ok, undone.error).toBe(true)
      waitOf(undone, 0, 'choice')
      expect(await commits.commit(room, undone, intent, 0)).toMatchObject({ kind: 'committed' })
      expect(await storedIds()).toEqual(await reachableIds())
      expect(await storedIds()).toHaveLength(1)
      expect((await reload()).getState()).toEqual(game.getState())
    } finally { commits.shutdown() }
  })

  it('rolls a failed commit back with its deletion and reclaims on the frozen retry', async () => {
    const { scheduler, tasks } = fakeScheduler()
    const commits = committer(scheduler)
    try {
      expect(await commits.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed', stepNo: 0 })
      const [action, choice, select, confirm] = provisionalScopeCommands(game)
      for (const command of [action!, choice!, select!]) expect(await commits.commit(room, command(), intent, 0)).toMatchObject({ kind: 'committed' })
      const beforeSwitch = await storedIds()
      await db.exec(`CREATE FUNCTION reject_step_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.step_no = 4 THEN RAISE EXCEPTION 'disk unavailable'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER reject_step BEFORE INSERT ON game_replay_steps FOR EACH ROW EXECUTE FUNCTION reject_step_fn();`)

      expect(await commits.commit(room, confirm!(), intent, 0)).toEqual({ kind: 'blocked', error: 'disk unavailable' })
      expect(await storedIds()).toEqual(beforeSwitch)

      await db.exec('DROP TRIGGER reject_step ON game_replay_steps')
      await tasks.shift()!.callback()
      expect(commits.isBlocked(room.id)).toBe(false)
      expect(await storedIds()).toEqual(await reachableIds())
      expect(await storedIds()).toHaveLength(3)

      finishProvisionalScope(await reload())
    } finally { commits.shutdown() }
  })

  it('rewrites a reachable record missing from storage on the retry instead of committing a dangling reference', async () => {
    const { scheduler, tasks } = fakeScheduler()
    const commits = committer(scheduler)
    try {
      expect(await commits.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed', stepNo: 0 })
      const [action, choice, select, confirm] = provisionalScopeCommands(game)
      for (const command of [action!, choice!]) expect(await commits.commit(room, command(), intent, 0)).toMatchObject({ kind: 'committed' })
      const [lost] = await storedIds()
      await db.prepare('DELETE FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').run(room.id, lost)

      expect(await commits.commit(room, select!(), intent, 0)).toEqual({ kind: 'blocked', error: `Room ${room.id} is missing 1 reachable recovery records` })
      await tasks.shift()!.callback()
      expect(commits.isBlocked(room.id)).toBe(false)
      expect(await storedIds()).toContain(lost)
      expect(await storedIds()).toEqual(await reachableIds())

      expect(await commits.commit(room, confirm!(), intent, 0)).toMatchObject({ kind: 'committed' })
      finishProvisionalScope(await reload())
    } finally { commits.shutdown() }
  })

  it('writes every reachable record again after an idempotent outcome', async () => {
    const persistence = new PostgresRoomPersistence(db)
    const commitReplay = vi.spyOn(persistence, 'commitReplay')
    const commits = committer(undefined, persistence)
    try {
      expect(await commits.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed', stepNo: 0 })
      const [action, choice] = provisionalScopeCommands(game)
      expect(await commits.commit(room, action!(), intent, 0)).toMatchObject({ kind: 'committed' })
      expect(await persistence.commitReplay(commitReplay.mock.calls.at(-1)![0])).toEqual({ kind: 'idempotent' })
      const [entry] = await storedIds()
      await db.prepare('DELETE FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').run(room.id, entry)

      expect(await commits.commit(room, choice!(), intent, 0)).toMatchObject({ kind: 'committed' })
      expect(await storedIds()).toContain(entry)
      expect(await storedIds()).toEqual(await reachableIds())
    } finally { commits.shutdown() }
  })

  it('restores a Room from only the recovery records its snapshot reaches', async () => {
    const persistence = new PostgresRoomPersistence(db)
    for (const command of provisionalScopeCommands(game)) {
      expect(command().ok).toBe(true)
      await persistence.save(room.id, serializeSessionSnapshot(game.state, game), meta)
    }
    const reachable = await reachableIds()
    expect((await storedIds()).length).toBeGreaterThan(reachable.length)

    const reads: string[] = []
    const fetched: string[] = []
    const restored = await reload(new PostgresRoomPersistence({
      transaction: db.transaction.bind(db),
      prepare: (sql: string) => {
        const statement = db.prepare(sql)
        if (!sql.includes('FROM room_recovery_nodes')) return statement
        return { ...statement, all: async <Row>(...args: unknown[]) => {
          reads.push(sql)
          const rows = await statement.all<Row & { node_id: string }>(...args)
          fetched.push(...rows.map(row => row.node_id))
          return rows
        } }
      },
    }))
    expect(reads).toHaveLength(2)
    expect(reads.every(sql => sql.includes('node_id = ANY'))).toBe(true)
    expect(fetched.toSorted()).toEqual(reachable)
    expect(restored.getState()).toEqual(game.getState())
    finishProvisionalScope(restored)
  })

  it('marks records as stored only when save() wrote them', async () => {
    const persistence = new PostgresRoomPersistence(db)
    const [action, choice] = provisionalScopeCommands(game)
    await persistence.save(room.id, serializeSessionSnapshot(game.state, game), meta)
    const commands = new CommandStore(db)
    const scope = await commands.issueScope('alice')
    const reserved = await commands.reserve('alice', { scopeId: scope.scopeId, commandId: randomUUID() }, room.id, { type: 'action', spaceId: 'house-redevelopment' })
    if (reserved.kind !== 'pending') throw new Error('expected a reservation')
    const receipt = { request: reserved.request, outcome: { ok: true as const, roomId: room.id, roomVersion: 1, stepNo: 1 } }
    await db.transaction(async () => { await commands.complete(receipt.request, receipt.outcome) })()

    expect(action!().ok).toBe(true)
    await persistence.save(room.id, serializeSessionSnapshot(game.state, game), meta, { receipt })
    expect(await storedIds()).toEqual([])
    expect(choice!().ok).toBe(true)
    await persistence.save(room.id, serializeSessionSnapshot(game.state, game), meta)
    expect(await storedIds()).toHaveLength(2)
    expect((await reload()).getState()).toEqual(game.getState())
  })

  describe('known recovery records', () => {
    const store = () => new RoomHistoryStore(db)
    const commitWith = async (history: RoomHistoryStore, snapshot: PersistedSessionSnapshot) => {
      const packed = history.prepare(room.id, snapshot)
      await db.transaction(async () => {
        await history.write(room.id, packed.nodes, packed.recoveryNodes)
        await history.reclaim(room.id, packed.recoveryIds)
      })()
      history.acceptReclaimed(room.id, packed)
      return packed
    }
    const sealed = (snapshot: PersistedSessionSnapshot): PersistedSessionSnapshot =>
      ({ ...snapshot, sessionCursor: { ...snapshot.sessionCursor, history: [] } })

    it('writes an entry again when it becomes reachable after a commit dropped it', async () => {
      await new PostgresRoomPersistence(db).save(room.id, null, meta)
      expect(game.takeAction(0, 'house-redevelopment').ok).toBe(true)
      const withEntry = serializeSessionSnapshot(game.state, game)
      const history = store()
      const [entry] = (await commitWith(history, withEntry)).recoveryIds
      await commitWith(history, sealed(withEntry))
      expect(await storedIds()).toEqual([])

      expect((await commitWith(history, withEntry)).recoveryNodes.map(node => node.id)).toEqual([entry])
      expect(await storedIds()).toEqual([entry])
    })

    it('replaces the known records with the ones a restore decoded', async () => {
      await new PostgresRoomPersistence(db).save(room.id, null, meta)
      expect(game.takeAction(0, 'house-redevelopment').ok).toBe(true)
      const withEntry = serializeSessionSnapshot(game.state, game)
      const history = store()
      const [entry] = (await commitWith(history, withEntry)).recoveryIds
      await db.prepare('DELETE FROM room_recovery_nodes WHERE room_id = ?').run(room.id)
      await history.restore(room.id, history.prepare(room.id, sealed(withEntry)).json)

      expect((await commitWith(history, withEntry)).recoveryNodes.map(node => node.id)).toEqual([entry])
      expect(await storedIds()).toEqual([entry])
    })
  })
})
