import { describe, expect, it } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { setWorkersAtHome } from '../../shared/domain/player'

import '../../shared/cards/A/A116_WoodCutter'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

describe('gained.field pseudo-stat', () => {
  it('writes gained.field to sourceCard when commitSelectionChoice plows', () => {
    const session = new GameSession(undefined, undefined, { playerCount: 4 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1

    state.players[0]!.fields = []

    session.loadState(state)
    const resp = session.takeAction(0, 'farmland')
    expect(resp.ok).toBe(true)

    const ctx = session.getEngineStack().peekPendingEnvelope()?.contextSnapshot as
      | { sourceCard?: string }
      | undefined
    if (ctx) ctx.sourceCard = 'TEST_PlowCard'

    const farmResp = session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } })
    expect(farmResp.ok).toBe(true)

    const stats = readCardResourceStats(session.getState().state.players[0]!, 'TEST_PlowCard')
    expect(stats?.gained?.field).toBe(1)
  })
})

describe('gained.stable pseudo-stat', () => {
  it('writes gained.stable to sourceCard when resolveChoice builds stables', () => {
    const session = new GameSession(undefined, undefined, { playerCount: 4 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1

    state.players[0]!.resources.wood = 10

    session.loadState(state)
    const resp = session.takeAction(0, 'farm-expansion')
    expect(resp.ok).toBe(true)

    const ctx = session.getEngineStack().peekPendingEnvelope()?.contextSnapshot as
      | { sourceCard?: string }
      | undefined
    if (ctx) ctx.sourceCard = 'TEST_StableCard'

    const farmResp = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 0 }] })
    expect(farmResp.ok).toBe(true)

    const stats = readCardResourceStats(session.getState().state.players[0]!, 'TEST_StableCard')
    expect(stats?.gained?.stable).toBe(1)
  })
})

describe('gained.occupation pseudo-stat', () => {
  it('does NOT write gained.occupation to the directly-played occupation card', () => {
    const session = new GameSession(undefined, undefined, { playerCount: 4 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = 1

    const player = state.players[0]!
    player.occupationHand.push('A116_WoodCutter')
    setWorkersAtHome(state, player, 2)
    player.resources.food = 5

    state.players[1]!.workersAvailable = 2
    state.players.slice(2).forEach((extraPlayer) => setWorkersAtHome(state, extraPlayer, 0))

    session.loadState(state)
    const lessonsResp = session.takeAction(0, 'lessons')
    expect(lessonsResp.ok).toBe(true)

    if (session.getState().interaction.stateId === 'wait') {
      session.resolveChoice(0, 'A116_WoodCutter')
    }

    const stats = readCardResourceStats(session.getState().state.players[0]!, 'A116_WoodCutter')
    expect(stats?.gained?.occupation ?? 0).toBe(0)
  })
})
