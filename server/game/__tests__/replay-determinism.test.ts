import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../../../shared/cards/register-all'
import { rehydrateState, serializeSessionSnapshot } from '../../../shared/session/serialization'
import { GameSession } from '../authoritative-session'
import { executeWorkloadCommand, type RoomWorkload } from '../../../scripts/bench/room-performance'
import { normalizeRandomIds } from '../../__tests__/_helpers/random-ids'

const workload = JSON.parse(readFileSync(new URL('../../../scripts/bench/fixtures/room-performance/4p-late.json', import.meta.url), 'utf8')) as RoomWorkload

const replay = () => {
  const session = new GameSession(rehydrateState(structuredClone(workload.initial)))
  for (const command of workload.commands) {
    if (command.type === 'restart') continue
    expect(executeWorkloadCommand(session, command).ok).toBe(true)
  }
  const snapshot = serializeSessionSnapshot(session.state, session)
  session.dispose()
  return snapshot
}

describe('replay determinism', { timeout: 120_000 }, () => {
  it('reproduces the same session from the same commands once random ids are renamed', () => {
    const first = replay()
    const second = replay()
    expect(JSON.stringify(first), 'rule state no longer mints random ids; normalizeRandomIds is unnecessary here').not.toBe(JSON.stringify(second))
    expect(normalizeRandomIds(first)).toEqual(normalizeRandomIds(second))
  })

  it('renames each random id consistently by first appearance', () => {
    const a = '0b7d2c1e-8f3a-4c2b-9d1e-5a6b7c8d9e0f'
    const b = '1c8e3d2f-9a4b-4d3c-8e2f-6b7c8d9e0f1a'
    expect(normalizeRandomIds({ z: [a, `pay-${b}`], a: { [b]: a } })).toEqual({
      a: { 'random-id-1': 'random-id-2' },
      z: ['random-id-2', 'pay-random-id-1'],
    })
  })

  it('names random ids in keys by insertion order, not by their random text', () => {
    const low = '00000000-0000-4000-8000-000000000000'
    const high = 'ffffffff-ffff-4fff-bfff-ffffffffffff'
    expect(normalizeRandomIds({ [high]: 1, [low]: 2 })).toEqual(normalizeRandomIds({ [low]: 1, [high]: 2 }))
  })
})
