import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { enterFeeding } from './_helpers/harvest-feeding'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6080,
    configure: state => {
      state.round = 4
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        markAllWorkersUsed(state, player)
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0, wood: 0, stone: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const CARD_ID = 'F080_MountainCave'

const feedingOf = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'feed') {
    throw new Error(`expected feeding, got ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction
}

describe('F080 Mountain Cave', () => {
  it('positive: exchanges exactly one wood for one stone during the harvest', () => {
    const session = harvest(player => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { wood: 3 })
    })
    const feeding = feedingOf(enterFeeding(session))
    expect(feeding.playerIndex).toBe(0)
    expect(feeding.request).toMatchObject({ maxTradeTimesBySourceId: { [CARD_ID]: 1 } })

    const before = session.getState()
    const forged = session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: CARD_ID, exchangeIndex: 0, count: 2, sourceName: CARD_ID }],
    })
    expect(forged.ok).toBe(false)
    expect(forged.state).toEqual(before.state)

    const response = session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: CARD_ID, exchangeIndex: 0, count: 1, sourceName: CARD_ID }],
    })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 2, stone: 1 })
  })

  it('negative: the card in hand offers no exchange, so feeding settles without a prompt', () => {
    const session = harvest(player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood: 3 })
    })
    const response = enterFeeding(session)
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('idle')
    expect(response.state.round).toBe(5)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 3, stone: 0 })
  })
})
