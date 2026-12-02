import { gzipSync } from 'node:zlib'
import { createTestDatabase } from '../../__tests__/_helpers/postgres'
import type { PostgresDatabase } from '../../database/postgres'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canonicalJson,
  encodeReplayFrame,
  frameHash,
  type JsonValue,
} from '../replay-codec.ts'
import { projectReplayParticipantNames, ReplayReadAbortedError, ReplayStore } from '../replay-store.ts'
import { createInitialState } from '../../../shared/session/state-bootstrap'

it('clears generated-name provenance when a replay identity replaces the seat name', () => {
  const initial = createInitialState(936, { playerCount: 2 })
  const projected = projectReplayParticipantNames(initial, new Map([[0, 'Player 6']]))
  expect(projected.players[0]).toMatchObject({ name: 'Player 6', nameIsDefault: false })
  expect(projected.players[1]).toMatchObject({ name: 'Player 2', nameIsDefault: true })
  expect(initial.players[0]).toMatchObject({ name: 'Player 1', nameIsDefault: true })
})

it('projects both named roles by player identity when archived names collide', () => {
  const initial = { ...createInitialState(936, { playerCount: 2, playerNames: ['Player 2'] }),
    log: [{ key: 'log.cardPassed', playerRefs: { fromPlayer: 'p1', toPlayer: 'p2' },
      params: { fromPlayer: 'Player 2', toPlayer: 'Player 2', cardId: 'A001' } }],
  }
  const projected = projectReplayParticipantNames(initial, new Map([[0, 'Deleted player (seat 1)'], [1, 'Player 2']]))
  expect(projected.log?.[0]?.params).toEqual({
    fromPlayer: 'Deleted player (seat 1)', toPlayer: 'Player 2', cardId: 'A001',
  })
  expect(initial.log[0].params?.fromPlayer).toBe('Player 2')
})

const cachedIdentityFields = {
  scores: [{ playerId: 'p1', playerName: 'wood', total: 0 }],
  log: [{
    key: 'log.test',
    playerId: 'p1',
    params: {
      player: 'wood',
      nested: ['wood', 'Bob'],
      resource: 'wood',
    },
  }],
}

const frames = [
  {
    round: 1,
    players: [
      {
        id: 'p1',
        name: 'wood',
        houseType: 'wood',
        minorHand: ['A'],
        occupationHand: ['B'],
        resources: { food: 0 },
      },
      {
        id: 'p2',
        name: 'Bob',
        minorHand: ['C'],
        occupationHand: ['D'],
        resources: { food: 0 },
        borrowedPlayedCardAnimalZones: [{ ownerPlayerId: 'p1', displayOwnerName: 'wood' }],
      },
    ],
    ...cachedIdentityFields,
  },
  {
    round: 1,
    players: [
      { id: 'p1', name: 'wood', houseType: 'wood', minorHand: ['A'], occupationHand: ['B'], resources: { food: 1 } },
      { id: 'p2', name: 'Bob', minorHand: ['C'], occupationHand: ['D'], resources: { food: 0 }, borrowedPlayedCardAnimalZones: [{ ownerPlayerId: 'p1', displayOwnerName: 'wood' }] },
    ],
    ...cachedIdentityFields,
  },
  {
    round: 2,
    players: [
      { id: 'p1', name: 'wood', houseType: 'wood', minorHand: ['A'], occupationHand: ['B'], resources: { food: 1 } },
      { id: 'p2', name: 'Bob', minorHand: ['C'], occupationHand: ['D'], resources: { food: 2 }, borrowedPlayedCardAnimalZones: [{ ownerPlayerId: 'p1', displayOwnerName: 'wood' }] },
    ],
    ...cachedIdentityFields,
  },
  {
    round: 2,
    players: [
      { id: 'p1', name: 'wood', houseType: 'wood', minorHand: [], occupationHand: ['B'], resources: { food: 1 } },
      { id: 'p2', name: 'Bob', minorHand: ['C'], occupationHand: ['D'], resources: { food: 2 }, borrowedPlayedCardAnimalZones: [{ ownerPlayerId: 'p1', displayOwnerName: 'wood' }] },
    ],
    ...cachedIdentityFields,
  },
] satisfies JsonValue[]

describe('ReplayStore', () => {
  let db: PostgresDatabase
  let store: ReplayStore

  beforeEach(async () => {
    db = await createTestDatabase()
    await db.prepare("INSERT INTO game_results (room_id, started_at, finished_at, rounds_played, player_count, enable_community_deck, enable_parent_cards, enable_through_the_seasons, enable_farmers_of_the_moor) VALUES ('room-1', 1, 2, 14, 2, 0, 0, 0, 0)").run()
    ;(await db.prepare('INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, ?, ?, 1, 1)')
      .run('room-1', 'completed', 'available'))
    ;(await db.prepare("INSERT INTO game_replays (room_id, schema_version, viewer_build_id, game_build_id, status, latest_step_no, missing_prefix, custom_cards_json, created_at) VALUES (?, 1, ?, ?, 'completed', 3, 0, ?, 1)")
      .run('room-1', 'a'.repeat(64), 'game-1', JSON.stringify([{
        cardType: 'minor',
        cardJson: { id: 'CUSTOM_1', name: 'Custom', deck: 'X', number: 1 },
      }])))
    ;(await db.prepare(`INSERT INTO game_result_players (room_id, player_index, display_name, game_player_id, score) VALUES (?, 0, ?, 'p1', 0)`)
      .run('room-1', 'wood'))
    ;(await db.prepare(`INSERT INTO game_result_players (room_id, player_index, display_name, game_player_id, score) VALUES (?, 1, ?, 'p2', 0)`)
      .run('room-1', 'Bob'))

    const encoded0 = encodeReplayFrame({
      frame: frames[0],
      previousFrame: null,
      stepNo: 0,
      previousCheckpointStepNo: 0,
    })
    const encoded1 = encodeReplayFrame({
      frame: frames[1],
      previousFrame: frames[0],
      stepNo: 1,
      previousCheckpointStepNo: 0,
    })
    const encoded2 = {
      payloadKind: 'checkpoint' as const,
      payloadGzip: gzipSync(canonicalJson(frames[2])),
      checkpointStepNo: 2,
      frameHash: frameHash(frames[2]),
    }
    const encoded3 = encodeReplayFrame({
      frame: frames[3],
      previousFrame: frames[2],
      stepNo: 3,
      previousCheckpointStepNo: 2,
    })
    const insert = db.prepare(`
      INSERT INTO game_replay_steps VALUES (
        @roomId, @stepNo, @roomVersion, @checkpointStepNo, @playerIndex,
        @commandType, @intentJson, @payloadKind, @payloadGzip, @frameHash, @createdAt
      )
    `)
    await Promise.all([
      { stepNo: 0, playerIndex: null, commandType: 'initial', intentJson: '{}', ...encoded0 },
      { stepNo: 1, playerIndex: 0, commandType: 'action', intentJson: '{"spaceId":"forest"}', ...encoded1 },
      { stepNo: 2, playerIndex: 1, commandType: 'action', intentJson: '{"spaceId":"fishing"}', ...encoded2 },
      { stepNo: 3, playerIndex: 0, commandType: 'choice', intentJson: '{"value":"confirm"}', ...encoded3 },
    ].map(async (step) => (await insert.run({
      roomId: 'room-1',
      roomVersion: step.stepNo,
      createdAt: 1_000 + step.stepNo,
      ...step,
    }))))
    store = new ReplayStore(db)
  })

  afterEach(async () => (await db.close()))

  it('returns a public manifest and reconstructs bounded segments', async () => {
    expect((await store.manifest('room-1'))).toEqual({
      ok: true,
      kind: 'replayManifest',
      apiVersion: 1,
      roomId: 'room-1',
      schemaVersion: 1,
      viewerBuildId: 'a'.repeat(64),
      gameBuildId: 'game-1',
      firstStepNo: 0,
      lastStepNo: 3,
      missingPrefix: false,
      participants: [
        { playerIndex: 0, displayName: 'wood' },
        { playerIndex: 1, displayName: 'Bob' },
      ],
      segments: [
        { checkpointStepNo: 0, firstStepNo: 0, lastStepNo: 1 },
        { checkpointStepNo: 2, firstStepNo: 2, lastStepNo: 3 },
      ],
      steps: [
        {
          stepNo: 0,
          roomVersion: 0,
          checkpointStepNo: 0,
          playerIndex: null,
          commandType: 'initial',
          intent: {},
          frameHash: frameHash(frames[0]),
          createdAt: 1_000,
        },
        {
          stepNo: 1,
          roomVersion: 1,
          checkpointStepNo: 0,
          playerIndex: 0,
          commandType: 'action',
          intent: { spaceId: 'forest' },
          frameHash: frameHash(frames[1]),
          createdAt: 1_001,
        },
        {
          stepNo: 2,
          roomVersion: 2,
          checkpointStepNo: 2,
          playerIndex: 1,
          commandType: 'action',
          intent: { spaceId: 'fishing' },
          frameHash: frameHash(frames[2]),
          createdAt: 1_002,
        },
        {
          stepNo: 3,
          roomVersion: 3,
          checkpointStepNo: 2,
          playerIndex: 0,
          commandType: 'choice',
          intent: { value: 'confirm' },
          frameHash: frameHash(frames[3]),
          createdAt: 1_003,
        },
      ],
      corruptRanges: [],
      customCards: [{
        cardType: 'minor',
        cardJson: { id: 'CUSTOM_1', name: 'Custom', deck: 'X', number: 1 },
      }],
    })

    const first = (await store.segment('room-1', 0))
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.steps.map((step) => step.frame)).toEqual(frames.slice(0, 2))
    expect(first.steps[1]).toMatchObject({
      stepNo: 1,
      playerIndex: 0,
      commandType: 'action',
      intent: { spaceId: 'forest' },
    })
  })

  it('retains generated-name provenance in replay participants', async () => {
    ;(await db.prepare("UPDATE game_result_players SET display_name = 'Player 2', name_is_default = player_index").run())
    expect((await store.manifest('room-1'))).toMatchObject({ participants: [
      { playerIndex: 0, displayName: 'Player 2' },
      { playerIndex: 1, displayName: 'Player 2', nameIsDefault: true },
    ] })
  })

  it('requires an exact step and frame hash for anchor evidence', async () => {
    const exact = (await store.anchor('room-1', 3, frameHash(frames[3])))
    expect(exact.ok).toBe(true)
    if (exact.ok) expect(exact.step.frame).toEqual(frames[3])

    expect((await store.anchor('room-1', 3, 'f'.repeat(64)))).toMatchObject({
      ok: false,
      code: 'anchor_mismatch',
    })
    expect((await store.anchor('room-1', 2, frameHash(frames[1])))).toMatchObject({
      ok: false,
      code: 'anchor_mismatch',
    })
  })

  it('reports a corrupt range and the next checkpoint without guessing a frame', async () => {
    ;(await db.prepare('UPDATE game_replay_steps SET payload_gzip = ? WHERE room_id = ? AND step_no = 1')
      .run(Buffer.from('broken'), 'room-1'))

    expect((await store.segment('room-1', 0))).toEqual({
      ok: false,
      code: 'replay_segment_unavailable',
      lifecycle: 'completed',
      message: 'Replay segment failed its integrity check',
      unavailableRange: {
        firstStepNo: 0,
        lastStepNo: 1,
        nextCheckpointStepNo: 2,
      },
    })
    expect((await store.anchor('room-1', 1, frameHash(frames[1])))).toMatchObject({
      ok: false,
      code: 'replay_segment_unavailable',
      verifiedAnchor: {
        stepNo: 1,
        frameHash: frameHash(frames[1]),
      },
    })
    const next = (await store.segment('room-1', 2))
    expect(next.ok).toBe(true)
  })

  const corruptStepOne = async () => (await db.prepare('UPDATE game_replay_steps SET payload_gzip = ? WHERE room_id = ? AND step_no = 1')
    .run(Buffer.from('broken'), 'room-1'))

  it('stops expanding a segment as soon as its frames exceed the size bound', async () => {
    await corruptStepOne()
    // Step 1 is corrupt, so reaching it would report an integrity failure instead.
    expect(await store.segment('room-1', 0, { maxStepBytes: 1 })).toEqual({
      ok: false,
      code: 'replay_segment_unavailable',
      lifecycle: 'completed',
      message: 'Replay response exceeds the public size limit',
    })
    expect(await store.segment('room-1', 2, { maxStepBytes: 1_000_000 })).toMatchObject({ ok: true })
  })

  it('does no database work for a read whose client already left', async () => {
    const controller = new AbortController()
    controller.abort()
    const prepare = vi.spyOn(db, 'prepare')
    await expect(store.segment('room-1', 0, { signal: controller.signal })).rejects.toBeInstanceOf(ReplayReadAbortedError)
    await expect(store.manifest('room-1', { signal: controller.signal })).rejects.toBeInstanceOf(ReplayReadAbortedError)
    await expect(store.anchor('room-1', 1, frameHash(frames[1]), { signal: controller.signal }))
      .rejects.toBeInstanceOf(ReplayReadAbortedError)
    expect(prepare).not.toHaveBeenCalled()
  })

  it('stops between frames once the client leaves', async () => {
    await corruptStepOne()
    const controller = new AbortController()
    const queries: string[] = []
    const watched = new ReplayStore({
      prepare: (sql: string) => {
        queries.push(sql)
        const statement = db.prepare(sql)
        return {
          ...statement,
          all: async (...values: unknown[]) => {
            const rows = await statement.all(...values)
            // Frame 0 decodes synchronously after the participant query; the
            // abort lands before the store's next turn reaches frame 1.
            if (sql.includes('game_result_players')) setImmediate(() => controller.abort())
            return rows
          },
        }
      },
    } as unknown as PostgresDatabase)
    await expect(watched.segment('room-1', 0, { signal: controller.signal })).rejects.toBeInstanceOf(ReplayReadAbortedError)
    expect(queries.at(-1)).toContain('game_result_players')
  })

  it('reports missing final rows instead of silently truncating the timeline', async () => {
    ;(await db.prepare('DELETE FROM game_replay_steps WHERE room_id = ? AND step_no = ?')
      .run('room-1', 3))

    const manifest = (await store.manifest('room-1'))
    expect(manifest.ok).toBe(true)
    if (!manifest.ok) return
    expect(manifest.lastStepNo).toBe(3)
    expect(manifest.steps.at(-1)?.stepNo).toBe(2)
    expect(manifest.corruptRanges).toEqual([{
      firstStepNo: 3,
      lastStepNo: 3,
    }])
  })

  it('reports a missing initial segment and its recovery checkpoint', async () => {
    ;(await db.prepare('DELETE FROM game_replay_steps WHERE room_id = ? AND step_no < ?')
      .run('room-1', 2))

    const manifest = (await store.manifest('room-1'))
    expect(manifest.ok).toBe(true)
    if (!manifest.ok) return
    expect(manifest.firstStepNo).toBe(0)
    expect(manifest.corruptRanges).toEqual([{
      firstStepNo: 0,
      lastStepNo: 1,
      nextCheckpointStepNo: 2,
    }])
  })

  it('uses current participant names in archived frames', async () => {
    ;(await db.prepare('UPDATE game_result_players SET display_name = ? WHERE room_id = ? AND player_index = 0')
      .run('Deleted player (seat 1)', 'room-1'))
    ;(await db.prepare('UPDATE game_result_players SET display_name = ? WHERE room_id = ? AND player_index = 1')
      .run('wood', 'room-1'))

    const segment = (await store.segment('room-1', 0))
    expect(segment.ok).toBe(true)
    if (!segment.ok) return
    expect(segment.steps[0]?.frame.players[0]?.name).toBe('Deleted player (seat 1)')
    expect(segment.steps[0]?.frame.players[0]?.id).toBe('p1')
    expect(segment.steps[0]?.frame.players[0]?.houseType).toBe('wood')
    expect(segment.steps[0]?.frame.players[1]?.name).toBe('wood')
    expect(segment.steps[0]?.frame.scores?.[0]?.playerName).toBe('Deleted player (seat 1)')
    expect(
      segment.steps[0]?.frame.players[1]?.borrowedPlayedCardAnimalZones?.[0]
        ?.displayOwnerName,
    ).toBe('Deleted player (seat 1)')
    expect(segment.steps[0]?.frame.log[0]?.params).toEqual({
      player: 'Deleted player (seat 1)',
      nested: ['wood', 'Bob'],
      resource: 'wood',
    })
  })

  it('redacts ambiguous name-only log fields when participant names collide', async () => {
    const collisionFrame = {
      ...frames[0],
      players: [
        { ...frames[0].players[0], name: 'Alice' },
        { ...frames[0].players[1], name: 'Alice' },
      ],
      log: [{ key: 'log.test', params: { player: 'Alice' } }],
    } satisfies JsonValue
    const encoded = encodeReplayFrame({
      frame: collisionFrame,
      previousFrame: null,
      stepNo: 0,
      previousCheckpointStepNo: 0,
    })
    ;(await db.prepare('DELETE FROM game_replay_steps WHERE room_id = ? AND step_no > 0')
      .run('room-1'))
    ;(await db.prepare(`
      UPDATE game_replay_steps
      SET payload_kind = ?, payload_gzip = ?, frame_hash = ?
      WHERE room_id = ? AND step_no = 0
    `).run(encoded.payloadKind, encoded.payloadGzip, encoded.frameHash, 'room-1'))
    ;(await db.prepare('UPDATE game_replays SET latest_step_no = 0 WHERE room_id = ?')
      .run('room-1'))
    ;(await db.prepare('UPDATE game_result_players SET display_name = ? WHERE room_id = ? AND player_index = 0')
      .run('Deleted player (seat 1)', 'room-1'))
    ;(await db.prepare('UPDATE game_result_players SET display_name = ? WHERE room_id = ? AND player_index = 1')
      .run('Alice', 'room-1'))

    const segment = (await store.segment('room-1', 0))
    expect(segment.ok).toBe(true)
    if (!segment.ok) return
    expect(segment.steps[0]?.frame.log[0]?.params?.player).toBe('Deleted player')
  })

  it('never exposes active or legacy replay payloads', async () => {
    ;(await db.prepare('INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, ?, NULL, 1, 1)').run('active-room', 'active'))
    ;(await db.prepare('INSERT INTO game_contexts (room_id, lifecycle, replay_status, created_at, updated_at) VALUES (?, ?, ?, 1, 1)').run(
      'legacy-room',
      'completed',
      'legacy_no_replay',
    ))

    expect((await store.manifest('active-room'))).toMatchObject({
      ok: false,
      code: 'context_changed',
      lifecycle: 'active',
    })
    expect((await store.manifest('legacy-room'))).toMatchObject({
      ok: false,
      code: 'replay_segment_unavailable',
      lifecycle: 'completed',
    })
    ;(await db.prepare("UPDATE game_replays SET status = 'recording' WHERE room_id = 'room-1'").run())
    expect((await store.manifest('room-1'))).toMatchObject({
      ok: false,
      code: 'replay_segment_unavailable',
      lifecycle: 'completed',
    })
  })
})
