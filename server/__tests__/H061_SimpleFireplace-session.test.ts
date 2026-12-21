import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'H061_SimpleFireplace'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8061,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, clay: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const exchangeOnce = (session: GameSession, from: string) => {
  const response = session.takeAnytimeAction(0, 'exchange')
  expect(response.ok, response.error).toBe(true)
  const option = options(response).find(candidate => candidate.sourceCard === CARD_ID
    && JSON.stringify(candidate).includes(from))
  expect(option, JSON.stringify(options(response))).toBeDefined()
  return session.resolveChoice(0, `bulk:${option!.value.split(':')[1]}=1`)
}

describe('H061 Simple Fireplace', () => {
  it('positive: played for one clay it is a cooking improvement', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.clay = 1
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.clay).toBe(0)
  })

  it('positive: cooks a wild boar into two food at any time', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.boar = 1
      player.houseAnimals = { '1-0': 'boar' }
    })
    const response = exchangeOnce(session, 'boar')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ boar: 0, food: 2 })
  })

  it('positive: cooks a vegetable into two food at any time', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.vegetable = 1
    })
    const response = exchangeOnce(session, 'vegetable')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 0, food: 2 })
  })

  it('negative: in hand it offers no cooking recipe', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.vegetable = 1
    })
    expect(anytimeExchangeSources(session.getState())).not.toContain(CARD_ID)
  })
})
