import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../../../shared/cards/register-all'
import { snapshotForWorker } from '../../../shared/session/recovery-catalog'
import { rehydrateState, serializeSessionSnapshot } from '../../../shared/session/serialization'
import { GameSession } from '../authoritative-session'
import { executeWorkloadCommand, type RoomWorkload } from '../../../scripts/bench/room-performance'

const parse = (json: string): RoomWorkload => JSON.parse(json) as RoomWorkload

const FIXTURES: Record<string, () => RoomWorkload> = {
  '2p': () => parse(readFileSync(new URL('../../../scripts/bench/fixtures/room-performance/2p.json', import.meta.url), 'utf8')),
  '4p': () => parse(readFileSync(new URL('../../../scripts/bench/fixtures/room-performance/4p.json', import.meta.url), 'utf8')),
  '4p-late': () => parse(readFileSync(new URL('../../../scripts/bench/fixtures/room-performance/4p-late.json', import.meta.url), 'utf8')),
}

const restart = (session: GameSession): GameSession => {
  const snapshot = structuredClone(snapshotForWorker(serializeSessionSnapshot(session.state, session)))
  session.dispose()
  return new GameSession(rehydrateState(snapshot))
}

describe('benchmark room fixtures', { timeout: 120_000 }, () => {
  it.each(Object.entries(FIXTURES))('replays every %s command to the end of the game', (_name, load) => {
    const workload = load()
    let session = new GameSession(rehydrateState(structuredClone(workload.initial)))
    const rejected: string[] = []
    for (const [index, command] of workload.commands.entries()) {
      if (command.type === 'restart') {
        session = restart(session)
        continue
      }
      const response = executeWorkloadCommand(session, command)
      if (!response.ok) rejected.push(`#${index} ${JSON.stringify(command)}: ${response.error}`)
    }
    const gameOver = session.state.gameOver
    session.dispose()
    expect(rejected.slice(0, 3), `${rejected.length} rejected commands; re-record the fixture`).toEqual([])
    expect(gameOver).toBe(true)
  })

  it('keeps engine node and frame ids when the session is restored before every command', () => {
    const workload = FIXTURES['4p-late']!()
    let continuous = new GameSession(rehydrateState(structuredClone(workload.initial)))
    let restored = new GameSession(rehydrateState(structuredClone(workload.initial)))
    const mismatches: string[] = []
    for (const [index, command] of workload.commands.entries()) {
      if (command.type === 'restart') {
        continuous = restart(continuous)
        continue
      }
      restored = restart(restored)
      const expected = executeWorkloadCommand(continuous, command)
      const actual = executeWorkloadCommand(restored, command)
      if (!actual.ok) mismatches.push(`#${index} ${JSON.stringify(command)}: ${actual.error}`)
      else if (JSON.stringify(actual.interaction) !== JSON.stringify(expected.interaction)) mismatches.push(`#${index} interaction differs`)
    }
    continuous.dispose()
    restored.dispose()
    expect(mismatches.slice(0, 3), `${mismatches.length} mismatches`).toEqual([])
  })
})
