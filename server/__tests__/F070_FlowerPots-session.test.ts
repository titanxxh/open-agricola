import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6070,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const CARD_ID = 'F070_FlowerPots'

const queued = (response: SessionResponse) => response.state.futureMeeples.filter(entry => entry.cardId === CARD_ID)

describe('F070 Flower Pots', () => {
  it('positive: played in round 6 places a vegetable on round 8', () => {
    const session = setup((player, state) => {
      state.round = 6
      player.minorHand = [CARD_ID]
      player.resources.clay = 1
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.clay).toBe(0)
    expect(queued(response)).toEqual([
      expect.objectContaining({ playerId: response.state.players[0]!.id, round: 8, resources: { vegetable: 1 } }),
    ])
  })

  it('positive: the vegetable arrives at the start of round 8', () => {
    const session = setup((player, state) => {
      state.round = 7
      player.minorPlayed = [CARD_ID]
      state.futureMeeples = [{
        id: `${CARD_ID}-${player.id}-8-0`, cardId: CARD_ID, playerId: player.id, round: 8,
        actionId: state.roundActionOrder[7] ?? null, resources: { vegetable: 1 },
      }]
      for (const seat of state.players) seat.resources.food = 10
    })
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    const response = autoAdvanceRoundEnd(session)

    expect(response.state.round).toBe(8)
    expect(response.state.players[0]!.resources.vegetable).toBe(1)
    expect(response.state.players[1]!.resources.vegetable).toBe(0)
    expect(queued(response)).toEqual([])
  })

  it('negative: played in round 7 places nothing', () => {
    const session = setup((player, state) => {
      state.round = 7
      player.minorHand = [CARD_ID]
      player.resources.clay = 1
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(queued(response)).toEqual([])
    expect(response.state.pendingFutureMeeples).toEqual([])
  })
})
