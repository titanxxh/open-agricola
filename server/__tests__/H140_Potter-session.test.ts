import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { enterFeeding } from './_helpers/harvest-feeding'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H140_Potter'
const POTTERY_YARD = 'B031_PotteryYard'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const harvest = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8140,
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
        Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0, clay: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const work = (configure: (player: PlayerState) => void) => {
  const session = createWorkSession({
    seed: 8141,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
      }
      configure(state.players[0]!)
    },
  })
  sessions.push(session)
  return session
}

const feedingOf = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'feed') {
    throw new Error(`expected feeding, got ${JSON.stringify(response.interaction)}`)
  }
  return response.interaction
}

describe('H140 Potter', () => {
  it('positive: turns exactly one clay into two food during the harvest', () => {
    const session = harvest(player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { clay: 3 })
    })
    const feeding = feedingOf(enterFeeding(session))
    expect(feeding.playerIndex).toBe(0)
    expect(feeding.request).toMatchObject({ maxTradeTimesBySourceId: { [CARD_ID]: 1 } })

    const forged = session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: CARD_ID, exchangeIndex: 0, count: 2, sourceName: CARD_ID }],
    })
    expect(forged.ok).toBe(false)

    const response = session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: CARD_ID, exchangeIndex: 0, count: 1, sourceName: CARD_ID }],
    })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.clay).toBe(2)
  })

  it('positive: counts as the Pottery for another card prerequisite', () => {
    const session = work(player => {
      player.occupationPlayed = [CARD_ID]
      player.minorHand = [POTTERY_YARD]
    })
    const response = playImprovement(session, POTTERY_YARD, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(POTTERY_YARD)
  })

  it('negative: the card in hand offers no exchange and no Pottery identity', () => {
    const session = harvest(player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { clay: 3 })
    })
    const response = enterFeeding(session)
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('idle')
    expect(response.state.players[0]!.resources.clay).toBe(3)

    const withoutPotter = work(player => { player.minorHand = [POTTERY_YARD] })
    const enter = withoutPotter.takeAction(0, 'meeting-place')
    expect(enter.state.players[0]!.minorPlayed).not.toContain(POTTERY_YARD)
    const options = enter.interaction.stateId === 'wait' ? enter.interaction.request.options ?? [] : []
    expect(options.some(option => option.value === POTTERY_YARD && !option.disabled)).toBe(false)
  })
})
