import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import type { PostgresDatabase } from '../../database/postgres'
import { GameSession } from '../authoritative-session'
import type { GameTermination } from '../../../shared/contract/protocol/game-termination'
import type { ReplayGameState, ReplayParticipant } from '../../../shared/contract/protocol/replay'
import { ReplayPackageSegmentDecoder } from '../../../shared/replay-package/decoder'
import type { ReplayPackageIndex } from '../../../shared/replay-package/format'
import { createReplayNameRemover, createReplayNameResolver } from '../../../shared/replay-package/names'
import { rehydrateState, type PersistedSessionSnapshot } from '../../../shared/session/serialization'
import { PostgresRoomPersistence } from '../persistence/postgres-adapter'
import { RoomCommitter } from '../room-committer'
import type { Room } from '../room'
import { encodeReplayFrame, type JsonValue } from '../replay-codec'
import { cardInfoboxText } from '../../../shared/projections/card-infobox'
import { resolveLogPlayerNames } from '../../../shared/events/log-player-names'
import { createWorkSession } from '../../__tests__/_helpers/session-fixtures'
import { ReplayStore } from '../replay-store'
import { claimReplayPackageJob, queueMissingReplayPackages, releaseReplayPackageJob, saveReplayPackageSegment } from '../replay-package/job-store'
import { ReplayPackageBuilder, type ArchivedReplayStep, type BuiltIndex } from '../replay-package/package-builder'
import { generateReplayPackage } from '../replay-package/package-generator'
import { ReplayPackageScheduler } from '../replay-package/scheduler'

type Command = { type: string; actor: number; actionId: string; value: string; payload: never }

let db: PostgresDatabase
beforeEach(async () => { db = await createTestDatabase() })
afterEach(async () => { await db.close() })

/** Records a whole two-player game, undo included, through the real committer. */
async function recordGame(roomId: string, names: string[], packageVersion: number | undefined, commandLimit = Infinity) {
  const workload = JSON.parse(readFileSync(join(import.meta.dirname, '../../../scripts/bench/fixtures/room-performance/2p.json'), 'utf8')) as {
    initial: PersistedSessionSnapshot; commands: Command[]
  }
  const restored = rehydrateState(workload.initial)
  restored.state.players.forEach((player, seat) => { player.name = names[seat]!; player.nameIsDefault = false })
  const session = new GameSession(restored)
  const committer = new RoomCommitter({
    persistence: new PostgresRoomPersistence(db), viewerBuildId: 'viewer', gameBuildId: 'game',
    viewerPackageVersion: async () => packageVersion, viewerBuildExists: () => true,
  })
  const room: Room = { id: roomId, session, players: [], seatOwners: [], maxPlayers: 2, version: 0, status: 'playing', startedAt: 1 }
  await committer.lockNewRoom(room)
  expect(await committer.prepareRoom(room, { missingPrefix: false })).toMatchObject({ kind: 'committed' })
  for (const command of workload.commands.filter(({ type }) => type !== 'restart').slice(0, commandLimit)) {
    const response = command.type === 'action' ? session.takeAction(command.actor, command.actionId)
      : command.type === 'choice' ? session.resolveChoice(command.actor, command.value, command.payload)
      : command.type === 'selection' ? session.commitSelectionChoice(command.actor, command.payload)
      : command.type === 'undoStep' ? session.undoStep() : session.undoAction()
    expect(response.ok, response.error).toBe(true)
    const result = await committer.commit(room, response, { commandType: command.type, intentJson: '{}' }, command.actor)
    if (result.kind === 'blocked') throw new Error(result.error)
  }
  committer.shutdown()
  return room
}

/** Stores hand-written frames as one ended game. */
async function archive(roomId: string, frames: JsonValue[], names: string[], packageVersion: number | null = 1) {
  await db.prepare("INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, 'completed', 'available', 1, 1)").run(roomId)
  await db.prepare(`INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count, enable_community_deck,
    enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor) VALUES (?, 1, 2, 14, 2, 0, 0, 0, 0)`).run(roomId)
  for (const [seat, name] of names.entries()) {
    await db.prepare('INSERT INTO game_result_players (room_id, player_index, display_name, game_player_id, score) VALUES (?, ?, ?, ?, 0)')
      .run(roomId, seat, name, `p${seat + 1}`)
  }
  await db.prepare(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, custom_cards_json, created_at, package_version)
    VALUES (?, 1, 'viewer', 'game', 'completed', ?, '[]', 1, ?)`).run(roomId, frames.length - 1, packageVersion)
  const rows = encodeRows(frames)
  for (const row of rows) {
    await db.prepare(`INSERT INTO game_replay_steps VALUES (@roomId, @step_no, @room_version, @checkpoint_step_no, @player_index,
      @command_type, @intent_json, @payload_kind, @payload_gzip, @frame_hash, @created_at)`).run({ roomId, ...row })
  }
  await queueMissingReplayPackages(db, 3)
  return rows
}

function encodeRows(frames: JsonValue[]): ArchivedReplayStep[] {
  let checkpoint = 0
  return frames.map((frame, stepNo) => {
    const encoded = encodeReplayFrame({ frame, previousFrame: frames[stepNo - 1] ?? null, stepNo, previousCheckpointStepNo: checkpoint })
    checkpoint = encoded.checkpointStepNo
    return {
      step_no: stepNo, room_version: stepNo, checkpoint_step_no: encoded.checkpointStepNo, player_index: 0, command_type: 'action',
      intent_json: `{"step":${stepNo}}`, payload_kind: encoded.payloadKind, payload_gzip: encoded.payloadGzip,
      frame_hash: encoded.frameHash, created_at: stepNo,
    }
  })
}

const scheduler = () => new ReplayPackageScheduler(db, 'test')
const jobOf = (roomId: string) => db.prepare('SELECT * FROM replay_package_jobs WHERE room_id = ?').get(roomId)

async function readPackage(roomId: string) {
  const stored = await db.prepare('SELECT index_json FROM replay_packages WHERE room_id = ?').get<{ index_json: string }>(roomId)
  const index = JSON.parse(stored!.index_json) as ReplayPackageIndex
  const segments = await db.prepare('SELECT * FROM replay_package_segments WHERE room_id = ? ORDER BY segment_no')
    .all<{ segment_no: number; content_hash: string; payload_gzip: Buffer }>(roomId)
  expect(segments.map(({ segment_no, content_hash }) => ({ segment_no, content_hash })))
    .toEqual(index.segments.map(({ segmentNo, contentHash }) => ({ segment_no: segmentNo, content_hash: contentHash })))
  const decoders = segments.map((segment, at) => {
    const json = gunzipSync(segment.payload_gzip)
    expect(createHash('sha256').update(segment.payload_gzip).digest('hex')).toBe(segment.content_hash)
    expect(index.segments[at]).toMatchObject({ gzipBytes: segment.payload_gzip.length, uncompressedBytes: json.length })
    return { json: json.toString(), decoder: new ReplayPackageSegmentDecoder(json.toString()) }
  })
  return { index, decoders }
}

/** Compares every step of every archive segment v1 can read; returns how many. */
async function expectSameAsV1(roomId: string) {
  const store = new ReplayStore(db)
  const manifest = await store.manifest(roomId)
  if (!manifest.ok) throw new Error(manifest.message)
  const { index, decoders } = await readPackage(roomId)
  const resolve = createReplayNameResolver(manifest.participants as ReplayParticipant[])
  let compared = 0
  for (const { checkpointStepNo } of manifest.segments) {
    const segment = await store.segment(roomId, checkpointStepNo)
    if (!segment.ok) continue
    for (const { frame, ...step } of segment.steps) {
      const found = decoders.find(({ decoder }) => decoder.firstStepNo <= step.stepNo && step.stepNo <= decoder.lastStepNo)
      expect(found, `step ${step.stepNo}`).toBeDefined()
      expect(resolve(found!.decoder.frameAt(step.stepNo))).toEqual(frame)
      const { checkpointStepNo: _ignored, ...summary } = step
      expect(index.steps.find(({ stepNo }) => stepNo === step.stepNo)).toEqual(summary)
      compared += 1
    }
  }
  return compared
}

/** Every position an archived game has is either playable or listed as unavailable, exactly once. */
function expectCompleteCover(index: BuiltIndex) {
  const covered = [...index.segments, ...index.unavailable]
    .flatMap(({ firstStepNo, lastStepNo }) => Array.from({ length: lastStepNo - firstStepNo + 1 }, (_, n) => firstStepNo + n))
    .sort((a, b) => a - b)
  expect(covered).toEqual(Array.from({ length: index.lastStepNo + 1 }, (_, n) => n))
}

const NAMES = ['Zażółć "Quote" Ω', 'Unique-Name-Béta']

it('publishes a completed game that decodes to the same steps as the v1 Replay', { timeout: 60_000 }, async () => {
  await recordGame('game', NAMES, 1)
  expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0, package_version: 1 })
  await scheduler().runDue()
  expect(await jobOf('game')).toMatchObject({ status: 'ready', attempts: 1, claim_id: null, last_error: null })

  const { index, decoders } = await readPackage('game')
  expectCompleteCover(index)
  expect(index.unavailable).toEqual([])
  expect(index.segments.map(({ firstStepNo }) => firstStepNo)).toEqual([0, 64, 128])
  for (const { json } of decoders) for (const name of NAMES) expect(json).not.toContain(JSON.stringify(name).slice(1, -1))
  expect(index.steps.some(({ commandType }) => commandType === 'undoStep')).toBe(true)
  expect(await expectSameAsV1('game')).toBe(index.lastStepNo + 1)

  // A renamed or deleted account changes only the manifest names.
  await db.prepare("UPDATE game_result_players SET display_name = 'Deleted player (seat 1)' WHERE player_index = 0").run()
  await expectSameAsV1('game')

  // Any jump order inside a segment gives the same Frame.
  const decoder = decoders[0]!.decoder
  const late = JSON.stringify(decoder.frameAt(60))
  decoder.frameAt(3)
  expect(JSON.stringify(decoder.frameAt(60))).toBe(late)
})

it('marks damaged ranges and publishes everything else', { timeout: 60_000 }, async () => {
  await recordGame('game', NAMES, 1)
  await db.prepare("UPDATE game_replay_steps SET frame_hash = ? WHERE step_no = 20").run('0'.repeat(64))
  await db.prepare('DELETE FROM game_replay_steps WHERE step_no IN (50, 51)').run()
  await db.prepare("UPDATE game_replay_steps SET payload_gzip = ? WHERE step_no = 96").run(Buffer.from('broken'))
  const { latest_step_no: last } = (await db.prepare('SELECT latest_step_no FROM game_replays').get<{ latest_step_no: number }>())!
  await db.prepare('DELETE FROM game_replay_steps WHERE step_no = ?').run(last)
  await scheduler().runDue()
  const { index } = await readPackage('game')
  expectCompleteCover(index)
  expect(index.unavailable).toEqual([
    { firstStepNo: 20, lastStepNo: 31, reason: 'damaged' },
    { firstStepNo: 50, lastStepNo: 63, reason: 'damaged' },
    { firstStepNo: 96, lastStepNo: 111, reason: 'damaged' },
    { firstStepNo: last, lastStepNo: last, reason: 'damaged' },
  ])
  expect(await expectSameAsV1('game')).toBeGreaterThan(80)
})

it('queues a terminated game with a package version, also when a new game replaces it', async () => {
  const persistence = new PostgresRoomPersistence(db)
  const termination = (): GameTermination => ({
    reason: 'solo_confirmation', intent: 'end', proposerIndex: 0, startedAt: 1, endedAt: Date.now(), round: 1,
    players: NAMES.map((displayName, playerIndex) => ({ playerIndex, displayName, agreedAt: 1 })),
  } as GameTermination)
  await recordGame('ended', NAMES, 1, 10)
  await persistence.terminate('ended', termination())
  expect(await jobOf('ended')).toMatchObject({ status: 'queued' })
  await scheduler().runDue()
  expect(await expectSameAsV1('ended')).toBe(11)

  await recordGame('v1', NAMES, undefined, 2)
  await persistence.terminate('v1', termination())
  expect(await jobOf('v1')).toBeUndefined()

  await recordGame('replaced', NAMES, 1, 2)
  await persistence.save('next', null, { createdBy: null, maxPlayers: 2, customCardDbIds: [], status: 'waiting', players: [] },
    { retireRoomId: 'replaced', retiredTermination: termination() })
  expect(await jobOf('replaced')).toMatchObject({ status: 'queued' })
})

it('rolls the whole ending back when the job cannot be queued', async () => {
  await recordGame('game', NAMES, 1, 2)
  await db.exec(`CREATE FUNCTION reject_job() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'job rejected'; END; $$ LANGUAGE plpgsql;
    CREATE TRIGGER reject_job BEFORE INSERT ON replay_package_jobs FOR EACH ROW EXECUTE FUNCTION reject_job();`)
  await expect(new PostgresRoomPersistence(db).terminate('game', {
    reason: 'solo_confirmation', intent: 'end', proposerIndex: 0, startedAt: 1, endedAt: 2, round: 1, players: [],
  } as GameTermination)).rejects.toThrow('job rejected')
  expect(await db.prepare("SELECT lifecycle FROM game_contexts WHERE room_id = 'game'").get()).toEqual({ lifecycle: 'active' })
})

it('does not queue a completed game without a package version', { timeout: 60_000 }, async () => {
  await recordGame('old', NAMES, undefined)
  await queueMissingReplayPackages(db, 3)
  expect(await db.prepare("SELECT status, package_version FROM game_replays WHERE room_id = 'old'").get())
    .toEqual({ status: 'completed', package_version: null })
  expect(await jobOf('old')).toBeUndefined()
})

const player = (id: string, name: string, extra: object = {}) => ({ id, name, ...extra })
const named = (first: string, second: string, filler = ''): JsonValue => ({
  filler,
  players: [
    player('p1', first, { playedCardAnimalZones: [{ id: 'a', ownerPlayerId: 'p1' }], farmCardAnimalZones: [{ id: 'f', ownerPlayerId: 'p2', displayOwnerName: second }] }),
    player('p2', second, { borrowedPlayedCardAnimalZones: [{ id: 'b', ownerPlayerId: 'p1', displayOwnerName: first }] }),
  ],
  log: [
    { key: 'x', params: { fromPlayer: first, toPlayer: second, count: 1 }, playerRefs: { fromPlayer: 'p1', toPlayer: 'p2' } },
    { key: 'x', playerId: 'p2', params: { player: second, resource: 'wood' } },
    { key: 'x', params: { playerName: first } },
    { key: 'x', params: { playerName: 'nobody' } },
    { key: 'x' },
  ],
  scores: [{ playerId: 'p1', playerName: first, total: 1 }, { playerId: 'p2', playerName: second, total: 2 }],
})

it.each([
  ['unique names', 'Alice', 'Bob', ['Alice', 'Bob']],
  ['one renamed', 'Alice', 'Bob', ['Deleted player (seat 1)', 'Bob']],
  ['a shared name', 'Same', 'Same', ['Same', 'Same']],
  ['a shared name with one seat deleted', 'Same', 'Same', ['Deleted player (seat 1)', 'Same']],
  ['names that look like placeholders', '@seats:1', '@seats:0', ['@seats:1', '@seats:0']],
])('replaces names in players, logs, zones and scores: %s', async (_case, first, second, current) => {
  await archive('game', [named(first, second), named(first, second, 'next')], current)
  await scheduler().runDue()
  expect(await expectSameAsV1('game')).toBe(2)
  if (!first.startsWith('@')) {
    const { decoders } = await readPackage('game')
    expect(decoders[0]!.json).not.toContain(first)
    expect(decoders[0]!.json).not.toContain(second)
  }
})

it('follows an archive checkpoint that came before its schedule', async () => {
  const frames = ['a', 'b', 'c', 'd'].map((letter) => ({ players: [], log: [], [letter]: letter }))
  const rows = await archive('game', frames, [])
  expect(rows.filter(({ payload_kind }) => payload_kind === 'checkpoint').length).toBeGreaterThan(1)
  await scheduler().runDue()
  expect((await readPackage('game')).index.segments).toHaveLength(1)
  expect(await expectSameAsV1('game')).toBe(4)
})

describe('segment limits', () => {
  const build = (sizes: number[], limits = { stepsPerSegment: 4, segmentBytes: 1000, singleFrameBytes: 5000 }) => {
    const frames = sizes.map((size, n) => ({ players: [], [`k${n}`]: 'x'.repeat(size) }))
    const builder = new ReplayPackageBuilder(frames.length - 1, limits)
    const segments = encodeRows(frames).flatMap((row) => builder.add(row))
    const { index, segments: rest } = builder.finish()
    expectCompleteCover(index)
    expect([...segments, ...rest]).toHaveLength(index.segments.length)
    for (const [at, { json }] of [...segments, ...rest].entries()) {
      const decoder = new ReplayPackageSegmentDecoder(Buffer.from(json).toString())
      const { firstStepNo, lastStepNo } = index.segments[at]!
      for (let step = firstStepNo; step <= lastStepNo; step++) {
        expect(decoder.frameAt(step)).toEqual(frames[step] as unknown as ReplayGameState)
      }
    }
    return index
  }
  const ranges = (index: BuiltIndex) => index.segments.map(({ firstStepNo, lastStepNo }) => [firstStepNo, lastStepNo])

  it('starts a segment after the step limit', () => {
    expect(ranges(build([1, 1, 1, 1, 1, 1, 1, 1, 1]))).toEqual([[0, 3], [4, 7], [8, 8]])
  })
  it('starts a segment early before its bytes pass the limit', () => {
    const index = build([400, 400, 400, 400])
    expect(ranges(index)).toEqual([[0, 1], [2, 3]])
    for (const segment of index.segments) expect(segment.uncompressedBytes).toBeLessThanOrEqual(1000)
  })
  it('gives one large Frame its own segment', () => {
    expect(ranges(build([1, 2000, 1, 1]))).toEqual([[0, 0], [1, 1], [2, 3]])
  })
  it('marks a Frame over the single-Frame limit as unavailable and continues', () => {
    const index = build([1, 6000, 6000, 1, 1])
    expect(ranges(index)).toEqual([[0, 0], [3, 4]])
    expect(index.unavailable).toEqual([{ firstStepNo: 1, lastStepNo: 2, reason: 'too_large' }])
  })
  it('keeps damage and size apart', () => {
    const frames = [{ players: [], a: 1 }, { players: [], a: 2 }]
    const rows = encodeRows(frames)
    rows[1]!.intent_json = '{broken'
    const builder = new ReplayPackageBuilder(1)
    rows.forEach((row) => builder.add(row))
    expect(builder.finish().index.unavailable).toEqual([{ firstStepNo: 1, lastStepNo: 1, reason: 'damaged' }])
  })
})

describe('job writes', () => {
  beforeEach(async () => { await archive('game', [named('A', 'B')], ['A', 'B']) })

  it('refuses data from an attempt that lost its job', async () => {
    const old = (await claimReplayPackageJob(db, 'one'))!
    await releaseReplayPackageJob(db, old)
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0 })
    const current = (await claimReplayPackageJob(db, 'two'))!
    const segment = { segmentNo: 0, contentHash: 'h', payloadGzip: Buffer.from('x') }
    await expect(saveReplayPackageSegment(db, old, segment)).rejects.toThrow('no longer owns')
    await saveReplayPackageSegment(db, current, segment)
  })
  it.each([
    ["UPDATE game_contexts SET replay_status = 'expired'"],
    ["UPDATE game_contexts SET lifecycle = 'removed', replay_status = NULL"],
  ])('stores nothing after the Replay is gone: %s', async (sql) => {
    const job = (await claimReplayPackageJob(db, 'one'))!
    await db.exec(sql)
    await expect(generateReplayPackage(db, job, new AbortController().signal)).rejects.toThrow('no longer owns')
    expect(await db.prepare('SELECT 1 FROM replay_packages').get()).toBeUndefined()
    expect(await db.prepare('SELECT 1 FROM replay_package_segments').get()).toBeUndefined()
  })
  it('disappears when the previous release deletes the Replay header', async () => {
    await scheduler().runDue()
    await db.exec('DELETE FROM game_replay_steps; DELETE FROM game_replays')
    for (const table of ['replay_package_jobs', 'replay_packages', 'replay_package_segments']) {
      expect(await db.prepare(`SELECT 1 FROM ${table}`).get()).toBeUndefined()
    }
  })
  it('records a failure and returns a stopped attempt to the queue', async () => {
    const stopped = scheduler()
    stopped.stop()
    await stopped.runDue()
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0 })
    const running = scheduler()
    const run = running.runDue()
    while ((await jobOf('game'))?.status !== 'running') await new Promise((done) => setTimeout(done, 1))
    running.stop()
    await run
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 0, claim_id: null })
    await db.exec('UPDATE replay_package_jobs SET package_version = 99')
    await scheduler().runDue()
    expect(await jobOf('game')).toMatchObject({ status: 'queued', attempts: 1, last_error: expect.stringContaining('99') })
  })
})

it('queues a game whose room locked a version when the previous release wrote its header and ending', async () => {
  await db.prepare("INSERT INTO game_contexts (room_id, lifecycle, phase, created_at, updated_at) VALUES ('game', 'active', 'waiting', 1, 1)").run()
  await new PostgresRoomPersistence(db).save('game', null, {
    createdBy: null, maxPlayers: 2, customCardDbIds: [], status: 'waiting', players: [], replayPackageVersion: 1,
  })
  expect((await new PostgresRoomPersistence(db).load('game'))?.meta.replayPackageVersion).toBe(1)
  // The statements of the previous release name none of the new columns.
  await db.exec(`INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, custom_cards_json, created_at)
    VALUES ('game', 1, 'viewer', 'game', 'recording', 0, '[]', 1);
    UPDATE game_replays SET status = 'completed', completed_at = 2;
    UPDATE game_contexts SET lifecycle = 'completed', phase = NULL, replay_status = 'available'`)
  expect(await queueMissingReplayPackages(db, 3)).toBe(1)
  expect(await queueMissingReplayPackages(db, 3)).toBe(0)
  expect(await jobOf('game')).toMatchObject({ status: 'queued', package_version: 1 })
})

it('writes the same bytes again for the same archive', () => {
  const rows = encodeRows([named('A', 'B'), named('A', 'B', 'next')])
  const serialize = () => {
    const builder = new ReplayPackageBuilder(1)
    rows.forEach((row) => builder.add(row))
    return builder.finish().segments.map(({ json }) => Buffer.from(json).toString())
  }
  expect(serialize()).toEqual(serialize())
})

/** Plays one Reed Seller sale in which every other player answers, through the real committer. */
async function recordReedSale(roomId: string, names: string[], packageVersion: number | undefined, answers: string[]) {
  const CARD = 'D159_ReedSeller'
  const session = createWorkSession({
    options: { playerCount: names.length, playerNames: names },
    configure: (state) => {
      state.players[0]!.occupationPlayed = [CARD]
      state.players[0]!.resources.reed = 1
      for (const player of state.players) player.resources.food = 2
    },
  })
  const committer = new RoomCommitter({
    persistence: new PostgresRoomPersistence(db), viewerBuildId: 'viewer', gameBuildId: 'game',
    viewerPackageVersion: async () => packageVersion, viewerBuildExists: () => true,
  })
  const room: Room = { id: roomId, session, players: [], seatOwners: [], maxPlayers: names.length, version: 0, status: 'playing', startedAt: 1 }
  await committer.lockNewRoom(room)
  await committer.prepareRoom(room, { missingPrefix: false })
  const live: Array<{ infobox: string | undefined; log: string[] }> = []
  const commit = async (response: ReturnType<GameSession['getState']>) => {
    expect(response.ok, response.error).toBe(true)
    const result = await committer.commit(room, response, { commandType: 'choice', intentJson: '{}' }, 0)
    if (result.kind === 'blocked') throw new Error(result.error)
    live.push(shown(session.buildSyncPayload(response, []).state as ReplayGameState))
    return response
  }
  let response = await commit(session.takeAnytimeAction(0, 'D159-reed-seller-anytime'))
  for (const answer of answers) {
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
      response = await commit(session.resolveChoice(response.interaction.request.fromPlayerIndex, 'confirm'))
    }
    response = await commit(session.resolveChoice(response.interaction.playerIndex!, answer))
  }
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
    response = await commit(session.resolveChoice(response.interaction.request.fromPlayerIndex, 'confirm'))
  }
  committer.shutdown()
  await new PostgresRoomPersistence(db).terminate(roomId, {
    reason: 'solo_confirmation', intent: 'end', proposerIndex: 0, startedAt: 1, endedAt: Date.now(), round: 1,
    players: names.map((displayName, playerIndex) => ({ playerIndex, displayName, agreedAt: 1 })),
  } as GameTermination)
  return live
}

/** What a viewer sees of the sale: the text on the card and the logged texts. */
const shown = (frame: ReplayGameState) => {
  const names = Object.fromEntries(frame.players.map((player) => [player.id, player.name]))
  return {
    infobox: cardInfoboxText(frame.players[0]!.cardStatePresentation?.D159_ReedSeller, names),
    log: frame.log.filter((entry) => entry.key === 'log.cardInfoboxChanged')
      .map((entry) => String(resolveLogPlayerNames(entry, names).params?.text)),
  }
}

async function shownByPackage(roomId: string) {
  const manifest = await new ReplayStore(db).manifest(roomId)
  if (!manifest.ok) throw new Error(manifest.message)
  const { index, decoders } = await readPackage(roomId)
  const resolve = createReplayNameResolver(manifest.participants as ReplayParticipant[])
  return index.steps.map(({ stepNo }) => shown(resolve(decoders.find(({ decoder }) => stepNo <= decoder.lastStepNo)!.decoder.frameAt(stepNo)))).slice(1)
}

async function shownByV1(roomId: string) {
  const store = new ReplayStore(db)
  const manifest = await store.manifest(roomId)
  if (!manifest.ok) throw new Error(manifest.message)
  const frames: ReplayGameState[] = []
  for (const { checkpointStepNo } of manifest.segments) {
    const segment = await store.segment(roomId, checkpointStepNo)
    if (!segment.ok) throw new Error(segment.message)
    frames.push(...segment.steps.map(({ frame }) => frame))
  }
  return frames.slice(1).map((frame) => ({
    // Old Viewer Builds know only plain text.
    infobox: frame.players[0]!.cardStatePresentation?.D159_ReedSeller?.infobox,
    log: frame.log.filter((entry) => entry.key === 'log.cardInfoboxChanged').map((entry) => String(entry.params?.text)),
    events: frame.events.flatMap((event) => event.type === 'card.infoboxChanged' ? [event.text] : []),
  }))
}

it('keeps the names of a Reed Seller sale out of the package and shows them like live play', async () => {
  const names = ['小明', '小红', '小刚', '小丽']
  const live = await recordReedSale('sale', names, 1, ['buy', 'decline', 'buy', 'p4'])
  expect(live.map(({ infobox }) => infobox)).toContain('小红: 2 <FOOD>; 小刚: —; 小丽: 2 <FOOD>')
  await scheduler().runDue()
  const { decoders } = await readPackage('sale')
  for (const { json } of decoders) for (const name of names) expect(json).not.toContain(name)
  expect(await shownByPackage('sale')).toEqual(live)
  const v1 = await shownByV1('sale')
  expect(v1.map(({ infobox, log }) => ({ infobox, log }))).toEqual(live)
  expect(v1.at(-1)!.events).toEqual(['小红: 2 <FOOD>', '小红: 2 <FOOD>; 小刚: —', '小红: 2 <FOOD>; 小刚: —; 小丽: 2 <FOOD>'])

  // Deleting an account changes the stored participant name and nothing else.
  await db.prepare("UPDATE game_termination_players SET display_name = '已删除玩家（座位 2）' WHERE player_index = 1").run()
  const deleted = live.map(({ infobox, log }) => ({
    infobox: infobox?.replace('小红', '已删除玩家（座位 2）'), log: log.map((text) => text.replace('小红', '已删除玩家（座位 2）')),
  }))
  expect(await shownByPackage('sale')).toEqual(deleted)
  expect((await shownByV1('sale')).map(({ infobox, log }) => ({ infobox, log }))).toEqual(deleted)
})

it.each([
  ['two players with one name', ['小明', '小红', '小红']],
  ['names with separators', ['小明', 'a: b; c', 'p2: 2 <FOOD>; ']],
  ['names that look like placeholders', ['@seats:1', '@seats:2', '{"playerId":"p1"}']],
])('shows each answer beside its own player: %s', async (_case, names) => {
  const live = await recordReedSale('sale', names, 1, ['buy', 'buy', 'p2'])
  expect(live.map(({ infobox }) => infobox)).toContain(`${names[1]}: 2 <FOOD>; ${names[2]}: 2 <FOOD>`)
  await scheduler().runDue()
  expect(await shownByPackage('sale')).toEqual(live)
  expect((await shownByV1('sale')).map(({ infobox, log }) => ({ infobox, log }))).toEqual(live)
  await db.prepare("UPDATE game_termination_players SET display_name = 'Deleted player (seat 3)' WHERE player_index = 2").run()
  expect((await shownByPackage('sale')).map(({ infobox }) => infobox)).toContain(`${names[1]}: 2 <FOOD>; Deleted player (seat 3): 2 <FOOD>`)
  expect((await shownByV1('sale')).map(({ infobox }) => infobox)).toContain(`${names[1]}: 2 <FOOD>; Deleted player (seat 3): 2 <FOOD>`)
})

it('keeps every name a cooperative log row refers to out of the package', () => {
  const players = ['Giver', 'Receiver', 'Owner'].map((name, seat) => ({ id: `p${seat + 1}`, name }))
  const frame = { round: 1, players, log: [
    { key: 'log.marketplaceTransfer', playerId: 'p1', playerRefs: { giver: 'p1', receiver: 'p2' }, params: { giver: 'Giver', receiver: 'Receiver' } },
    { key: 'log.partnerStablesBuilt', playerId: 'p1', playerRefs: { owner: 'p3' }, params: { player: 'Giver', owner: 'Owner', count: 1 } },
  ] } as unknown as ReplayGameState
  const stored = createReplayNameRemover()(frame)
  expect(JSON.stringify(stored)).not.toMatch(/Giver|Receiver|Owner/)
  const resolve = createReplayNameResolver(['Anna', 'Ben', 'Cleo'].map((displayName, playerIndex) => ({ playerIndex, displayName })))
  expect(resolve(stored).log?.map(entry => entry.params)).toEqual([
    { giver: 'Anna', receiver: 'Ben' }, { player: 'Anna', owner: 'Cleo', count: 1 },
  ])
})
