import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'H165_Swineherd'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8165,
    configure: state => {
      state.round = 9
      revealRoundSpaces(state, 'pig-market', 'sheep-market')
      state.actionSpaces.find(space => space.id === 'pig-market')!.resources.boar = 1
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.pastures = [{ id: 'pen', tiles: [{ row: 0, col: 4 }], animalType: null, animalCount: 0 }]
        Object.assign(player.resources, { food: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const settle = (session: GameSession, first: SessionResponse) => {
  let response = first
  while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg') {
    expect(response.ok, response.error).toBe(true)
    response = session.resolveChoice(0, 'confirm', { zones: response.interaction.request.zones })
  }
  expect(response.ok, response.error).toBe(true)
  return response
}

describe('H165 Swineherd', () => {
  it('positive: Pig Market gives an extra wild boar and one food', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const response = settle(session, session.takeAction(0, 'pig-market'))
    expect(response.state.players[0]!.resources).toMatchObject({ boar: 2, food: 1 })
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID)).toBe(true)
  })

  it('negative: Sheep Market and an opponent at Pig Market get nothing extra', () => {
    const own = setup(player => { player.occupationPlayed = [CARD_ID] })
    const sheep = settle(own, own.takeAction(0, 'sheep-market'))
    expect(sheep.state.players[0]!.resources).toMatchObject({ sheep: 1, boar: 0, food: 0 })

    const opponent = setup((_player, state) => { state.players[1]!.occupationPlayed = [CARD_ID] })
    const pigs = settle(opponent, opponent.takeAction(0, 'pig-market'))
    expect(pigs.state.players[0]!.resources).toMatchObject({ boar: 1, food: 0 })
    expect(pigs.state.players[1]!.resources).toMatchObject({ boar: 0, food: 0 })
  })
})
