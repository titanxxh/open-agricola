import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G009_DairySupply'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7009,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const playPassingMinor = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  const inHand = () => response.state.players[0]!.minorHand.includes(CARD_ID)
  if (inHand() && response.interaction.stateId === 'wait') {
    const branch = options(response).find(option => option.value.startsWith('action-improvement-'))
    if (branch) response = choose(session, response, branch.value)
  }
  return inHand() ? choose(session, response, CARD_ID) : response
}

const occupy = (state: GameState, spaceId: string) => {
  const opponent = state.players[1]!
  state.actionSpaces.find(space => space.id === spaceId)!.takenBy.push({ playerId: opponent.id, workerId: opponent.workers[0]!.id })
}

const PASTURES = [
  { id: 'sheep-pasture', tiles: [{ row: 0, col: 3 }], animalType: null, animalCount: 0 },
  { id: 'cattle-pasture', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0 },
]

describe('G009 Dairy Supply', () => {
  it('positive: with Fishing and Sheep Market occupied it gives one sheep and one cattle and passes on', () => {
    const session = setup((player, state) => {
      state.round = 2
      revealRoundSpaces(state, 'sheep-market')
      occupy(state, 'fishing')
      occupy(state, 'sheep-market')
      player.minorHand = [CARD_ID]
      player.resources.food = 1
      player.pastures = PASTURES.map(pasture => ({ ...pasture }))
    })
    let response = playPassingMinor(session)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, sheep: 1, cattle: 1 })
    if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
      response = session.resolveChoice(0, 'confirm', {
        zones: [
          { id: 'sheep-pasture', zoneType: 'pasture', animalType: 'sheep', animalCount: 1 },
          { id: 'cattle-pasture', zoneType: 'pasture', animalType: 'cattle', animalCount: 1 },
        ],
      })
      expect(response.ok, response.error).toBe(true)
    }
    expect(response.state.players[0]!.resources).toMatchObject({ sheep: 1, cattle: 1 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('positive: with only Fishing occupied it gives just one sheep', () => {
    const session = setup((player, state) => {
      occupy(state, 'fishing')
      player.minorHand = [CARD_ID]
      player.resources.food = 1
    })
    const response = playPassingMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, sheep: 1, cattle: 0 })
  })

  it('negative: with neither space occupied the food is paid and no animal is gained', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.food = 1
    })
    const response = playPassingMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, sheep: 0, cattle: 0 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(false)
  })
})
