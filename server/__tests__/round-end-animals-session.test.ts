import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { workersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession, forkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (sheep: number[]) => {
  const session = createWorkSession({ options: { playerCount: 4 }, configure: state => {
    state.round = 8
    const forest = state.actionSpaces.find(space => space.id === 'forest')!
    for (const [seat, player] of state.players.entries()) {
      Object.assign(player.resources, { food: 10, sheep: sheep[seat], boar: 0, cattle: 0 })
      forest.takenBy.push(...workersAtHome(state, player).map(worker => ({ playerId: player.id, workerId: worker.id })))
    }
  } })
  sessions.push(session)
  return session
}
const placeOneSheep = (session: GameSession, { interaction }: SessionResponse) => {
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'animal-reorg')
  const zones = interaction.request.zones.map(zone => ({ ...zone, animalType: null, animalCount: 0 }))
  const house = zones.findIndex(zone => zone.zoneType === 'house')
  const response = session.resolveChoice(interaction.playerIndex, 'confirm', {
    zones: zones.map((zone, index) => index === house ? { ...zone, animalType: 'sheep', animalCount: 1 } : zone),
  })
  expect(response.ok, response.error).toBe(true)
  return response
}
const nextRound = { interaction: { stateId: 'idle' }, state: { round: 9, roundPhase: 'work' } }

describe('animals still unplaced when the round ends', () => {
  it('asks each owner once and then starts the next round', () => {
    const session = setup([0, 2, 0, 1])
    const first = session.performRoundEnd()
    expect(first.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'animal-reorg' } })
    const second = placeOneSheep(session, first)
    expect(second.interaction).toMatchObject({ playerIndex: 3, request: { kind: 'animal-reorg' } })
    const next = placeOneSheep(session, second)
    expect(next).toMatchObject(nextRound)
    expect(next.state.players.map(player => player.resources.sheep)).toEqual([0, 1, 0, 1])
  })

  it('starts the next round when the room restarts before the placement', () => {
    const session = setup([0, 1, 0, 0])
    session.performRoundEnd()
    const restarted = forkSession(session)
    sessions.push(restarted)
    expect(placeOneSheep(restarted, restarted.getState())).toMatchObject(nextRound)
  })
})
