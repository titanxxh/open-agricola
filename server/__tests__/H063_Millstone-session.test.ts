import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'H063_Millstone'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8063,
    configure: state => {
      state.round = 3
      revealRoundSpaces(state, 'grain-utilization')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const bake = (session: GameSession, grain: number, actor = 0) => {
  let response = session.takeAction(actor, 'grain-utilization')
  expect(response.ok, response.error).toBe(true)
  if (response.state.players[actor]!.resources.grain > 0) {
    response = session.resolveChoice(actor, `count-G057_MasterOven-${grain}`)
    expect(response.ok, response.error).toBe(true)
  }
  return response
}

describe('H063 Millstone', () => {
  it.each([
    { grain: 1, food: 7 },
    { grain: 2, food: 12 },
  ])('positive: baking $grain grain in one action gives two additional food once', ({ grain, food }) => {
    const response = bake(setup(player => {
      player.minorPlayed = [CARD_ID, 'G057_MasterOven']
      player.resources.grain = grain
    }), grain)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, food })
  })

  it('negative: without the card in play, or for an opponent\'s bake, nothing is added', () => {
    const inHand = bake(setup(player => {
      player.minorHand = [CARD_ID]
      player.minorPlayed = ['G057_MasterOven']
      player.resources.grain = 1
    }), 1)
    expect(inHand.state.players[0]!.resources).toMatchObject({ grain: 0, food: 5 })

    const opponent = bake(setup((player, state) => {
      player.minorPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.minorPlayed = ['G057_MasterOven']
      state.players[1]!.resources.grain = 1
    }), 1, 1)
    expect(opponent.state.players.map(player => player.resources.food)).toEqual([0, 5])
  })

  it('negative: using the space only to sow gives nothing', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.fields = [{ row: 0, col: 4, stacks: [] }]
      player.resources.grain = 1
    })
    session.takeAction(0, 'grain-utilization')
    const response = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 4, crop: 'grain' }] })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, food: 0 })
  })
})
