import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { migratePostgres } from '../database/migrations'
import type { PostgresDatabase } from '../database/postgres'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { PostgresRoomPersistence } from '../game/persistence/postgres-adapter'
import { parseRoomBody } from '../game/persistence/room-body-codec'
import { snapshotToRoom } from '../game/room'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import { createTestDatabase } from './_helpers/postgres'
import { assertRejectedUnchanged, undoAvailability, undoHistorySeats } from './_helpers/session-assertions'
import { forkSession } from './_helpers/session-fixtures'

type CaseName = 'mid-action' | 'feeding-queue' | 'post-disclosure' | 'engine-blocked' | 'before-action-window' | 'turn-offer' | 'provisional-scope' | 'reorganize'
type FallbackCaseName = 'moonshine' | 'paper-knife'
type StoredRow = Record<string, string | number | null>
type StoredRoom = {
  playerCount: number
  stateJson: string
  historyNodes: StoredRow[]
  recoveryNodes: StoredRow[]
}
type LegacyRoom = StoredRoom & {
  interaction: { playerIndex: number; kind: string; sourceCard: string | null; options: string[] }
  allowedCommands: string[]
}
type Admission = { allowedCommands: string[]; anytimeActions: string[] }
type FallbackRoom = StoredRoom & {
  choice: Admission & { sourceCard: string; options: string[] }
  blocked: Admission
}
type StoredBody = {
  state: unknown
  frameDelta: unknown
  rawFrameHash: string
  sessionCursor: {
    undoHistory: string[]
    actionStartIndex: number | null
    engineStackCursor: { frames: Array<Record<string, unknown>> }
    provisionalContinuationScopes: Array<{ checkpointRef: string }>
  }
}
type Wait = Extract<SessionResponse['interaction'], { stateId: 'wait' }>

const fixture: { producer: string; rooms: Record<CaseName, LegacyRoom> } = JSON.parse(
  gunzipSync(readFileSync(new URL('./fixtures/legacy-undo-history.json.gz', import.meta.url))).toString(),
)
const CASES = Object.keys(fixture.rooms) as CaseName[]
const fallbackFixture: { producer: string; rooms: Record<FallbackCaseName, FallbackRoom> } = JSON.parse(
  gunzipSync(readFileSync(new URL('./fixtures/fallback-scope-room.json.gz', import.meta.url))).toString(),
)
const ROOMS: Record<CaseName | FallbackCaseName, StoredRoom> = { ...fixture.rooms, ...fallbackFixture.rooms }
const UPDATED_AT = 1_765_400_000_000
const NONE = { undoCommands: [], historyLength: 0, hasActionStartSnapshot: false }
const KEPT: ReadonlySet<CaseName> = new Set(['engine-blocked', 'before-action-window'])

let db: PostgresDatabase
const sessions: GameSession[] = []
beforeEach(async () => { db = await createTestDatabase() })
afterEach(async () => {
  sessions.splice(0).forEach(session => session.dispose())
  await db.close()
})

const insertRoom = async (name: CaseName | FallbackCaseName) => {
  const room = ROOMS[name]
  await db.prepare(`INSERT INTO rooms (id, state_json, max_players, status, version, created_at, updated_at, started_at)
    VALUES (?, ?, ?, 'playing', 7, ?, ?, ?)`).run(name, room.stateJson, room.playerCount, UPDATED_AT - 60_000, UPDATED_AT, UPDATED_AT - 60_000)
  for (const row of room.historyNodes) {
    await db.prepare(`INSERT INTO room_history_nodes (room_id, node_id, kind, previous_id, length, record_json, identity_json, checksum)
      VALUES (@roomId, @node_id, @kind, @previous_id, @length, @record_json, @identity_json, @checksum)`).run({ roomId: name, ...row })
  }
  for (const row of room.recoveryNodes) {
    await db.prepare(`INSERT INTO room_recovery_nodes (room_id, node_id, kind, body_json, checksum)
      VALUES (@roomId, @node_id, @kind, @body_json, @checksum)`).run({ roomId: name, ...row })
  }
}

const insertAll = async () => { for (const name of CASES) await insertRoom(name) }

const runMigration55 = async () => {
  await db.prepare('DELETE FROM postgres_schema_migrations WHERE version = 55').run()
  await migratePostgres(db)
}

const storedRooms = async () => db.prepare('SELECT id, state_json, version, updated_at FROM rooms ORDER BY id')
  .all<{ id: string; state_json: string; version: number; updated_at: number }>()
const storedRecovery = async () => db.prepare('SELECT room_id, node_id, kind, body_json, checksum FROM room_recovery_nodes ORDER BY room_id, node_id')
  .all<{ room_id: string; node_id: string; kind: string; body_json: string; checksum: string }>()
const storedBody = async (name: CaseName | FallbackCaseName) => {
  const row = await db.prepare('SELECT state_json FROM rooms WHERE id = ?').get<{ state_json: string }>(name)
  return parseRoomBody(row!.state_json) as StoredBody
}
const migrateRoom = async (name: CaseName) => {
  await insertRoom(name)
  const before = (await storedBody(name)).sessionCursor
  expect(before.undoHistory.length, name).toBeGreaterThan(0)
  await runMigration55()
  const after = (await storedBody(name)).sessionCursor
  expect(after.undoHistory, name).toEqual(KEPT.has(name) ? before.undoHistory : [])
  expect(after.actionStartIndex, name).toBeNull()
  expect(after.engineStackCursor.frames.filter(frame => 'undoBoundaryOnResolve' in frame), name).toEqual([])
}

const storedCheckpoint = async (name: CaseName | FallbackCaseName, ref: string) => {
  const row = await db.prepare('SELECT body_json FROM room_recovery_nodes WHERE room_id = ? AND node_id = ?').get<{ body_json: string }>(name, ref)
  return parseRoomBody(row!.body_json) as { undoHistory: string[]; actionStartIndex: number | null }
}

const load = async (name: CaseName | FallbackCaseName): Promise<GameSession> => {
  const snapshot = await new PostgresRoomPersistence(db).load(name)
  const room = snapshotToRoom(snapshot!)
  expect(room.snapshotRehydrationFailed ?? false).toBe(false)
  sessions.push(room.session)
  return room.session
}

const saveAndLoad = async (name: CaseName | FallbackCaseName, session: GameSession): Promise<GameSession> => {
  await new PostgresRoomPersistence(db).save(name, session.withCtx(() => serializeSessionSnapshot(session.state, session)), {
    createdBy: null, maxPlayers: ROOMS[name].playerCount, customCardDbIds: [], status: 'playing', players: [],
  })
  return load(name)
}

const waitOf = (response: SessionResponse, playerIndex: number, kind: Wait['request']['kind']): Wait => {
  expect(response.ok, response.error).toBe(true)
  const interaction = response.interaction
  if (interaction.stateId !== 'wait') throw new Error(`expected ${kind}, got ${interaction.stateId}`)
  expect({ playerIndex: interaction.playerIndex, kind: interaction.request.kind }).toEqual({ playerIndex, kind })
  return interaction
}

const options = (interaction: Wait) => interaction.request.kind === 'choice' ? interaction.request.options.map(option => option.value) : []

const restoredAtStoredPrompt = async (name: CaseName) => {
  const session = await load(name)
  const response = session.getState()
  const stored = fixture.rooms[name].interaction
  const interaction = waitOf(response, stored.playerIndex, stored.kind as Wait['request']['kind'])
  expect(interaction.sourceCard ?? null).toBe(stored.sourceCard)
  expect(options(interaction)).toEqual(stored.options)
  return { session, response }
}

const expectRefused = (session: GameSession, command: 'undoStep' | 'undoAction', error: string) => {
  const response = session[command]()
  expect(response.ok).toBe(false)
  expect(response.error).toBe(error)
}

const stepBackAndRedo = (session: GameSession, response: SessionResponse, redo: () => SessionResponse, expectBack: (back: SessionResponse) => void) => {
  expect(undoAvailability(response).undoCommands).toEqual(['undoStep'])
  const back = session.undoStep()
  expect(back.ok, back.error).toBe(true)
  expectBack(back)
  const again = redo()
  expect(again.ok, again.error).toBe(true)
  return again
}

describe('migration 55 clears retained undo history', () => {
  it('clears every stored history and action start once, keeps the history of rooms waiting on a blocked host and leaves the rest of the row alone', async () => {
    await insertAll()
    const roomsBefore = await storedRooms()
    const recoveryBefore = await storedRecovery()
    const bodiesBefore = Object.fromEntries(roomsBefore.map(row => [row.id, parseRoomBody(row.state_json) as StoredBody]))

    await runMigration55()

    const roomsAfter = await storedRooms()
    expect(roomsAfter.map(({ id, version, updated_at }) => ({ id, version, updated_at })))
      .toEqual(roomsBefore.map(({ id, version, updated_at }) => ({ id, version, updated_at })))
    for (const name of CASES) {
      const before = bodiesBefore[name]!
      const after = await storedBody(name)
      expect({ state: after.state, frameDelta: after.frameDelta, rawFrameHash: after.rawFrameHash }, name)
        .toEqual({ state: before.state, frameDelta: before.frameDelta, rawFrameHash: before.rawFrameHash })
      expect(after.sessionCursor.undoHistory, name).toEqual(KEPT.has(name) ? before.sessionCursor.undoHistory : [])
      expect(after.sessionCursor.actionStartIndex, name).toBeNull()
      expect(after.sessionCursor.engineStackCursor.frames.filter(frame => 'undoBoundaryOnResolve' in frame), name).toEqual([])
    }
    expect(bodiesBefore['engine-blocked']!.sessionCursor.undoHistory).toHaveLength(2)
    expect(bodiesBefore['before-action-window']!.sessionCursor).toMatchObject({ undoHistory: [expect.any(String)], actionStartIndex: 0 })
    expect(bodiesBefore.reorganize!.sessionCursor.engineStackCursor.frames.map(frame => frame.undoBoundaryOnResolve)).toEqual([undefined, false])

    const [scope] = (await storedBody('provisional-scope')).sessionCursor.provisionalContinuationScopes
    expect(await storedCheckpoint('provisional-scope', scope!.checkpointRef)).toMatchObject({ undoHistory: [], actionStartIndex: null })
    const recoveryAfter = await storedRecovery()
    const changedRecovery = recoveryAfter.filter((row, index) => row.body_json !== recoveryBefore[index]!.body_json)
    expect(changedRecovery.map(row => [row.room_id, row.node_id, row.kind])).toEqual([['provisional-scope', scope!.checkpointRef, 'checkpoint']])
    expect(recoveryAfter.map(({ room_id, node_id, kind }) => ({ room_id, node_id, kind })))
      .toEqual(recoveryBefore.map(({ room_id, node_id, kind }) => ({ room_id, node_id, kind })))

    await runMigration55()

    expect(await storedRooms()).toEqual(roomsAfter)
    expect(await storedRecovery()).toEqual(recoveryAfter)
  })

  it('continues a room stopped mid-action after an opponent confirmation', async () => {
    await migrateRoom('mid-action')
    const { session, response } = await restoredAtStoredPrompt('mid-action')
    expect(undoAvailability(response)).toEqual(NONE)
    expectRefused(session, 'undoStep', 'no history to undo')

    const skipped = session.resolveChoice(1, '__skip__')
    waitOf(skipped, 1, 'confirm-next-player')
    expect(skipped.state.players[1]!.houseType).toBe('clay')
    const again = stepBackAndRedo(session, skipped, () => session.resolveChoice(1, '__skip__'),
      back => expect(options(waitOf(back, 1, 'choice'))).toEqual(['action-improvement-2', '__skip__']))
    expectRefused(session, 'undoAction', 'no action snapshot')

    const reloaded = await saveAndLoad('mid-action', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(again))
    const next = reloaded.resolveChoice(1, 'confirm')
    expect(next.ok, next.error).toBe(true)
    expect(next.interaction.stateId).toBe('idle')
    expect(next.state.currentPlayerIndex).toBe(0)
    expect(undoAvailability(next)).toEqual(NONE)
  })

  it('continues the feeding queue between seat changes', async () => {
    await migrateRoom('feeding-queue')
    const { session, response } = await restoredAtStoredPrompt('feeding-queue')
    expect(undoAvailability(response)).toEqual(NONE)
    expectRefused(session, 'undoStep', 'no history to undo')

    const fed = session.resolveChoice(1, 'confirm', { selections: [] })
    waitOf(fed, 2, 'feed')
    expect(undoAvailability(fed)).toEqual(NONE)

    const reloaded = await saveAndLoad('feeding-queue', session)
    expect(undoAvailability(reloaded.getState())).toEqual(NONE)
    waitOf(reloaded.getState(), 2, 'feed')
    expect(reloaded.resolveChoice(2, 'confirm', { selections: [] }).ok).toBe(true)
  })

  it('clears the history after a disclosure and lets the next answer step back to its prompt', async () => {
    await migrateRoom('post-disclosure')
    const { session, response } = await restoredAtStoredPrompt('post-disclosure')
    expect(fixture.rooms['post-disclosure'].allowedCommands).toContain('undoStep')
    expect(session.state.pendingUndoBoundary).toBe(false)
    expect(undoAvailability(response)).toEqual(NONE)
    const vegetables = session.state.players[0]!.resources.vegetable

    const traded = session.resolveChoice(0, 'trade:3:2')
    expect(waitOf(traded, 0, 'choice').sourceCard).toBe('B003_Moonshine')
    expect(traded.state.players[0]!.resources.vegetable).toBe(vegetables - 2)
    const again = stepBackAndRedo(session, traded, () => session.resolveChoice(0, 'trade:3:2'), back => {
      expect(options(waitOf(back, 0, 'choice'))).toEqual(['trade:3:2', 'cancel'])
      expect(back.state.players[0]!.resources.vegetable).toBe(vegetables)
    })
    expectRefused(session, 'undoAction', 'no action snapshot')

    const reloaded = await saveAndLoad('post-disclosure', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(again))
    expect(waitOf(reloaded.resolveChoice(0, 'pass'), 0, 'confirm-next-player').stateId).toBe('wait')
  })

  it('keeps the history of an engine-blocked room so its seat can step out of the block', async () => {
    await migrateRoom('engine-blocked')
    const { session, response } = await restoredAtStoredPrompt('engine-blocked')
    expect(undoAvailability(response).undoCommands).toEqual(['undoStep'])
    expectRefused(session, 'undoAction', 'no action snapshot')

    const window = session.undoStep()
    expect(waitOf(window, 1, 'choice').promptKey).toBe('ui.interactionBeforeAnytime')
    expect(undoAvailability(window).undoCommands).toEqual(['undoStep', 'undoAction'])
    const idle = session.undoStep()
    expect(idle.ok, idle.error).toBe(true)
    expect(idle.interaction.stateId).toBe('idle')
    expect(idle.state.currentPlayerIndex).toBe(1)
    expect(idle.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    expect(undoAvailability(idle)).toEqual(NONE)

    const placed = session.takeAction(1, 'clay-pit')
    waitOf(placed, 1, 'confirm-next-player')
    expect(undoAvailability(placed).undoCommands).toEqual(['undoStep', 'undoAction'])

    const reloaded = await saveAndLoad('engine-blocked', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(placed))
    expect(reloaded.undoAction().interaction.stateId).toBe('idle')
  })

  it('keeps the history of a room resting at the before-action window so its payer can leave a payment it cannot make', async () => {
    await migrateRoom('before-action-window')
    const { session, response } = await restoredAtStoredPrompt('before-action-window')
    expect(fixture.rooms['before-action-window'].allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
    expect(undoAvailability(response).undoCommands).toEqual(['undoStep'])
    expectRefused(session, 'undoAction', 'no action snapshot')

    const blocked = session.resolveChoice(1, 'continue')
    waitOf(blocked, 1, 'engine-blocked')
    expect(undoHistorySeats(session)).toEqual([undefined, undefined])
    expect(undoAvailability(blocked).undoCommands).toEqual(['undoStep'])
    const window = session.undoStep()
    expect(options(waitOf(window, 1, 'choice'))).toEqual(['continue'])
    expect(undoAvailability(window).undoCommands).toEqual(['undoStep', 'undoAction'])

    const reloaded = await saveAndLoad('before-action-window', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(window))
    const idle = reloaded.undoAction()
    expect(idle.ok, idle.error).toBe(true)
    expect(idle.interaction.stateId).toBe('idle')
    expect(idle.state.currentPlayerIndex).toBe(1)
    expect(idle.state.actionSpaces.find(space => space.id === 'forest')!.takenBy ?? []).toEqual([])
    expect(undoAvailability(idle)).toEqual(NONE)
    const placed = reloaded.takeAction(1, 'day-laborer')
    waitOf(placed, 1, 'confirm-next-player')
    expect(undoHistorySeats(reloaded)).toEqual([1])
    expect(undoAvailability(placed).undoCommands).toEqual(['undoStep', 'undoAction'])
  })

  it('continues an untouched extra-turn offer without its stored offer entry', async () => {
    await migrateRoom('turn-offer')
    const { session, response } = await restoredAtStoredPrompt('turn-offer')
    expect(fixture.rooms['turn-offer'].allowedCommands).toEqual(expect.arrayContaining(['undoStep', 'undoAction']))
    expect(undoAvailability(response)).toEqual(NONE)
    expectRefused(session, 'undoAction', 'no action snapshot')

    const taken = session.resolveChoice(0, 'seq-4')
    expect(taken.ok, taken.error).toBe(true)
    expect(taken.state.currentPlayerIndex).toBe(0)
    expect(undoAvailability(taken).undoCommands).toContain('undoStep')
    const back = session.undoStep()
    expect(options(waitOf(back, 0, 'choice'))).toEqual(['seq-4', 'seq-7'])
    const again = session.resolveChoice(0, 'seq-4')
    expect(again.ok, again.error).toBe(true)

    const reloaded = await saveAndLoad('turn-offer', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(again))
  })

  it('rolls a provisional scope back to its cleared checkpoint', async () => {
    await migrateRoom('provisional-scope')
    const { session, response } = await restoredAtStoredPrompt('provisional-scope')
    expect(undoAvailability(response)).toEqual(NONE)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes.map(scope => scope.checkpoint.history.length)).toEqual([0])

    let declined = session.resolveChoice(1, '__skip__')
    while (declined.interaction.stateId === 'wait' && declined.interaction.request.kind === 'confirm-player-switch') {
      declined = session.resolveChoice(declined.interaction.request.fromPlayerIndex, 'confirm')
    }
    waitOf(declined, 0, 'farm-select')
    expect(declined.state.log.filter(entry => entry.key === 'log.provisionalContinuationRollback')).toHaveLength(1)
    expect(declined.state.players[0]!).toMatchObject({ rooms: 2, resources: { clay: 7, reed: 3, stone: 2 } })
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    expect(undoAvailability(declined)).toEqual(NONE)

    const reloaded = await saveAndLoad('provisional-scope', session)
    const farm = waitOf(reloaded.getState(), 0, 'farm-select')
    if (farm.request.kind !== 'farm-select') throw new Error('expected room selection')
    const adjacent = { row: 1, col: 1 }
    const beyond = { row: 0, col: 1 }
    expect(farm.request.farm.selectableTiles).toEqual(expect.arrayContaining([adjacent, beyond]))
    const rejected = assertRejectedUnchanged(reloaded, () => reloaded.commitSelectionChoice(0, { rooms: [beyond] }))
    expect(rejected.error).toBe('NOT_CONNECTED')
    const built = reloaded.commitSelectionChoice(0, { rooms: [adjacent] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.roomTiles).toContainEqual(adjacent)
  })

  it('strips the retired reorganization marker and continues the reorganization', async () => {
    await migrateRoom('reorganize')
    const { session, response } = await restoredAtStoredPrompt('reorganize')
    expect(undoAvailability(response)).toEqual(NONE)
    expect(session.createSessionPrivateCursor().engineStackCursor.frames.map(frame => frame.reason)).toEqual(['top-level', 'reorganize'])

    const interaction = waitOf(response, 0, 'animal-reorg')
    if (interaction.request.kind !== 'animal-reorg') throw new Error('expected animal reorganization')
    const confirmed = session.resolveChoice(0, 'confirm', { zones: interaction.request.zones })
    expect(confirmed.ok, confirmed.error).toBe(true)
    expect(confirmed.interaction.stateId === 'wait' && confirmed.interaction.request.kind).not.toBe('animal-reorg')

    const reloaded = await saveAndLoad('reorganize', session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(confirmed))
  })

  it('seals the entries an older release wrote after the migration at their first command', async () => {
    await insertRoom('post-disclosure')
    const { session, response } = await restoredAtStoredPrompt('post-disclosure')
    expect(undoHistorySeats(session)).toEqual([undefined, undefined, undefined])
    expect(session.state.pendingUndoBoundary).toBe(false)
    expect(undoAvailability(response)).toEqual(NONE)

    const traded = session.resolveChoice(0, 'trade:3:2')
    expect(waitOf(traded, 0, 'choice').sourceCard).toBe('B003_Moonshine')
    expect(undoHistorySeats(session)).toEqual([0])
    expect(undoAvailability(traded)).toEqual({ undoCommands: ['undoStep'], historyLength: 1, hasActionStartSnapshot: false })
    const back = session.undoStep()
    expect(options(waitOf(back, 0, 'choice'))).toEqual(['trade:3:2', 'cancel'])
    expectRefused(session, 'undoStep', 'no history to undo')
  })
})

describe('a room stored at an engine-blocked prompt with the retired undoAction fallback scope', () => {
  const FALLBACK_CASES = (Object.keys(fallbackFixture.rooms) as FallbackCaseName[])
    .flatMap(name => [[name, 'without migration 55'], [name, 'after migration 55']] as const)
  const admission = (interaction: Wait): Admission => ({
    allowedCommands: interaction.allowedCommands,
    anytimeActions: interaction.anytimeActions.map(action => action.id),
  })

  it.each(FALLBACK_CASES)('leaves the %s block through undoStep %s and continues', async (name, migration) => {
    const stored = fallbackFixture.rooms[name]
    await insertRoom(name)
    const before = (await storedBody(name)).sessionCursor
    expect(before.provisionalContinuationScopes).toEqual([expect.objectContaining({ fallbackCommand: 'undoAction', guarded: false })])
    if (migration === 'after migration 55') {
      await runMigration55()
      const after = (await storedBody(name)).sessionCursor
      expect(after.undoHistory).toEqual(before.undoHistory)
      expect(after.actionStartIndex).toBeNull()
      expect(await storedCheckpoint(name, after.provisionalContinuationScopes[0]!.checkpointRef))
        .toMatchObject({ undoHistory: [], actionStartIndex: null })
    }

    const session = await load(name)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([expect.objectContaining({ guarded: false })])
    const blocked = session.getState()
    expect(admission(waitOf(blocked, 0, 'engine-blocked'))).toEqual({ ...stored.blocked, allowedCommands: ['undoStep'] })
    expect(assertRejectedUnchanged(session, () => session.undoAction()).error).toBe('no action snapshot')

    const back = session.undoStep()
    const choice = waitOf(back, 0, 'choice')
    expect(choice.sourceCard).toBe(stored.choice.sourceCard)
    expect(options(choice)).toEqual(stored.choice.options)
    expect(admission(choice)).toEqual({ allowedCommands: stored.choice.allowedCommands, anytimeActions: ['exchange', ...stored.choice.anytimeActions] })
    expect(choice.anytimeActions.find(action => action.id === 'exchange')?.descriptionPreview)
      .toMatchObject({ effectPreview: { kind: 'exchangeCatalog', choices: [expect.objectContaining({ sourceCard: '__basic__' })] } })
    expect(choice.rejectedCommandKeys).toBeUndefined()
    expect(back.state.pendingUndoBoundary).toBe(true)
    expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
    const fork = forkSession(session)
    sessions.push(fork)
    expect(fork.takeAnytimeAction(0, 'discard-goods').ok).toBe(true)

    const [play, decline] = stored.choice.options
    if (name === 'moonshine') {
      expect(choice.request.kind === 'choice' && choice.request.options.find((option) => option.value === play)).toMatchObject({
        disabled: true,
        disabledReasonKey: 'cards.B003_Moonshine.choicePlayUnplayable',
      })
      assertRejectedUnchanged(session, () => session.resolveChoice(0, play!))
    } else {
      const again = session.resolveChoice(0, play!)
      expect(undoAvailability(again).undoCommands).toEqual(['undoStep'])
      waitOf(again, 0, 'engine-blocked')
      expect(again.state.players[0]!.occupationPlayed).not.toContain('B149_OpenAirFarmer')
      expect(session.createSessionPrivateCursor().provisionalContinuationScopes).toEqual([])
      waitOf(session.undoStep(), 0, 'choice')
    }

    const declined = session.resolveChoice(0, decline!)
    const confirm = waitOf(declined, 0, 'confirm-next-player')
    const reloaded = await saveAndLoad(name, session)
    expect(undoAvailability(reloaded.getState())).toEqual(undoAvailability(declined))
    if (confirm.request.kind !== 'confirm-next-player') throw new Error('expected the next-player confirmation')
    const next = reloaded.resolveChoice(confirm.request.nextPlayerIndex, 'confirm')
    expect(next.ok, next.error).toBe(true)
    expect(next.state.currentPlayerIndex).toBe(1)
  })
})
