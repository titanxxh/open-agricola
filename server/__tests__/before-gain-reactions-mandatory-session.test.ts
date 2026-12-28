import { afterEach, describe, it } from 'vitest'
import assert from 'node:assert/strict'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import * as audit09Harvest from './_helpers/audit/ae-negative-09-harvest'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const ok = (response: SessionResponse) => { assert.equal(response.ok, true, response.error); return response }
const triggerOptions = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.request.kind === 'select-trigger'
    ? response.interaction.request.options.filter(option => !option.disabled).map(option => option.value)
    : []

const occupationSession = ({ minors, occupations, cardStates = {} }: {
  minors: string[]
  occupations: string[]
  cardStates?: Record<string, { extraData: Record<string, unknown> }>
}) => {
  const session = createWorkSession({ seed: 42, configure: state => {
    state.round = 5
    state.players.forEach(player => { player.resources.food = 10 })
    const player = state.players[0]!
    player.minorPlayed = minors
    player.occupationPlayed = occupations
    player.occupationHand = ['A116_WoodCutter', '__test_placeholder__']
    player.cardStates = cardStates
  } })
  sessions.push(session)
  return session
}

describe('before rewards without a decline resolve without a Pass prompt', () => {
  it('positive: D049 Bookshelf and D152 Patron both pay out before an occupation without asking', () => {
    const session = occupationSession({ minors: ['D049_Bookshelf'], occupations: ['D152_Patron'] })
    const response = ok(session.takeAction(0, 'lessons'))
    assert.deepEqual(triggerOptions(response), [])
    assert.ok(response.state.players[0]!.occupationPlayed.includes('A116_WoodCutter'))
    assert.equal(response.state.players[0]!.resources.food, 10 + 3 + 2 - 1)
  })

  it('positive: E051 Whale Oil pays its stored food alongside D049 Bookshelf without asking', () => {
    const session = occupationSession({
      minors: ['D049_Bookshelf', 'E051_WhaleOil'],
      occupations: [],
      cardStates: { E051_WhaleOil: { extraData: { foodCount: 2 } } },
    })
    const response = ok(session.takeAction(0, 'lessons'))
    assert.deepEqual(triggerOptions(response), [])
    assert.equal(response.state.players[0]!.resources.food, 10 + 3 + 2)
  })

  it('negative: E051 Whale Oil with no stored food adds nothing to the occupation window', () => {
    const session = occupationSession({
      minors: ['D049_Bookshelf', 'E051_WhaleOil'],
      occupations: [],
      cardStates: { E051_WhaleOil: { extraData: { foodCount: 0 } } },
    })
    const response = ok(session.takeAction(0, 'lessons'))
    assert.deepEqual(triggerOptions(response), [])
    assert.equal(response.state.players[0]!.resources.food, 10 + 3)
  })

  it('positive: A065 Seed Pellets grain is settled before D017 Drill Harrow is offered', () => {
    const session = audit09Harvest.pellets({ extra: ['D017_DrillHarrow'] })
    audit09Harvest.sessions.push(session)
    const response = ok(session.takeAction(0, 'grain-utilization'))
    assert.equal(response.state.players[0]!.resources.grain, 1)
    assert.equal(triggerOptions(response).includes('A065_SeedPellets'), false)
    audit09Harvest.sessions.splice(0).forEach(s => s.dispose())
  })
})
