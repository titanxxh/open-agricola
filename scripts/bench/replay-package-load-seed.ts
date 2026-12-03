import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GameSession } from '../../server/game/authoritative-session.ts'
import { RoomCommitter } from '../../server/game/room-committer.ts'
import { PostgresRoomPersistence } from '../../server/game/persistence/postgres-adapter.ts'
import type { Room } from '../../server/game/room.ts'
import { initializeDatabase, getDb } from '../../server/db.ts'
import { closeResources, getResources } from '../../server/storage/runtime.ts'
import { ReplayResources } from '../../server/storage/replay-resources.ts'
import { rehydrateState } from '../../shared/session/serialization.ts'
import { executeWorkloadCommand, type RoomWorkload } from './room-performance.ts'

/**
 * Fills an isolated database (DATABASE_URL, S3_*) for replay-package-load.ts.
 * `rooms <prefix> <count>` adds late four-player games in progress.
 * `archive <roomId> <steps> <historyCopies>` plays one long game to its end through the normal commit path.
 */
// LOAD_WORKLOAD: output of `late-game-workload.ts record`.
const [mode, id, count, copies] = process.argv.slice(2)
assert.ok(mode && id && count, 'usage: rooms <prefix> <count> | archive <roomId> <steps> <historyCopies>')
assert.match(process.env.DATABASE_URL ?? '', /@127\.0\.0\.1:/, 'only an isolated local database')
await initializeDatabase()
const db = getDb()
const persistence = new PostgresRoomPersistence(db)
const resources = new ReplayResources(getResources())
const viewerBuildId = process.env.REPLAY_VIEWER_BUILD_ID!
const committer = new RoomCommitter({
  persistence, resources, viewerBuildId, gameBuildId: process.env.GAME_BUILD_ID!,
  viewerBuildExists: async build => !!await resources.viewer(build),
  viewerPackageVersion: async build => (await resources.viewer(build))?.replayPackageVersion,
})
const workload = JSON.parse(readFileSync(process.env.LOAD_WORKLOAD!, 'utf8')) as RoomWorkload

async function createRoom(roomId: string, historyCopies = 1): Promise<Room> {
  const source = structuredClone(workload.initial)
  // The fixture repeats the recorded log so that the frames reach the size of a long production game.
  const log = Array.from({ length: historyCopies }, () => structuredClone(source.state.log)).flat()
  const initial = { ...source, state: { ...source.state, log } }
  const players = []
  for (let playerIndex = 0; playerIndex < 4; playerIndex++) {
    const userId = `${roomId}-u${playerIndex}`
    await db.prepare("INSERT INTO users (id,username,display_name,password_hash,created_at) VALUES (?,?,?,'probe',1)")
      .run(userId, userId, `P${playerIndex}`)
    await db.prepare('INSERT INTO sessions (token,user_id,expires_at,created_at,auth_policy_version) VALUES (?,?,?,?,2)')
      .run(`${userId}-token`, userId, Date.now() + 86_400_000, Date.now())
    players.push({ playerIndex, name: initial.state.players[playerIndex]!.name, userId, ws: null as never })
  }
  const room: Room = {
    id: roomId, session: new GameSession(rehydrateState(initial)), players, maxPlayers: 4,
    seatOwners: players.map(({ playerIndex, name, userId }) => ({ playerIndex, name, userId })),
    status: 'playing', version: 0, startedAt: Date.now(), createdBy: players[0]!.userId,
  }
  await committer.lockNewRoom(room)
  const prepared = await committer.prepareRoom(room, { missingPrefix: false })
  if (prepared.kind === 'blocked') throw new Error(prepared.error)
  return room
}

try {
  if (mode === 'rooms') {
    for (let index = 0; index < Number(count); index++) (await createRoom(`${id}-${index}`)).session.dispose()
  } else {
    const room = await createRoom(id, Number(copies ?? 1))
    const first = workload.commands[0]!
    assert.ok(first.type === 'action')
    const play = async (command: RoomWorkload['commands'][number]): Promise<void> => {
      if (command.type === 'restart') return
      const response = executeWorkloadCommand(room.session, command)
      assert.equal(response.ok, true, `${JSON.stringify(command)}: ${response.error}`)
      const result = await committer.commit(room, response, { commandType: command.type, intentJson: JSON.stringify(command) }, command.actor)
      if (result.kind === 'blocked') throw new Error(result.error)
    }
    // Undoing the first action and playing it again makes the game long without changing how it ends.
    const step = async () => (await db.prepare('SELECT latest_step_no AS n FROM game_replays WHERE room_id=?').get<{ n: number }>(id))!.n
    while (await step() < Number(count) - workload.commands.length) {
      await play(first)
      await play({ type: 'undoAction', actor: first.actor })
    }
    for (const command of workload.commands) await play(command)
    const row = await db.prepare('SELECT latest_step_no, status, package_version FROM game_replays WHERE room_id=?').get(id)
    const size = JSON.stringify(room.session.state).length
    console.log(JSON.stringify({ ...row, lastStateBytes: size }))
    room.session.dispose()
  }
} finally { closeResources(); await db.close() }
