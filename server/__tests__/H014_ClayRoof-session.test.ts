import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H014_ClayRoof'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8014,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const buildRoom = (session: GameSession) => {
  let response = session.takeAction(0, 'farm-expansion')
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice') {
    const branch = options(response).find(option => option.labelKey === 'actions.construct.name')
    expect(branch, JSON.stringify(response.interaction)).toBeDefined()
    response = choose(session, response, branch!.value)
  }
  return response
}

const finish = (session: GameSession, initial: SessionResponse) => {
  let response = initial
  for (let step = 0; step < 10 && response.interaction.stateId === 'wait'
    && response.interaction.request.kind === 'choice'; step += 1) {
    const option = options(response).find(candidate => !candidate.disabled && candidate.value !== '__skip__')
    if (!option) break
    response = session.resolveChoice(response.interaction.playerIndex, option.value)
  }
  return response
}

describe('H014 Clay Roof', () => {
  it('positive: a clay room is built with seven clay and no reed', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.houseType = 'clay'
      player.resources.clay = 7
    })
    const selecting = buildRoom(session)
    expect(selecting.interaction.stateId === 'wait' && selecting.interaction.request.kind).toBe('farm-select')
    const response = finish(session, session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.roomTiles).toHaveLength(3)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })
  })

  it('positive: with one reed only one reed is replaced', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.houseType = 'clay'
      Object.assign(player.resources, { clay: 6, reed: 1 })
    })
    buildRoom(session)
    const response = finish(session, session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.roomTiles).toHaveLength(3)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })
  })

  it('positive: renovating to clay pays three clay and no reed', () => {
    const session = setup((player, state) => {
      state.round = 6
      revealRoundSpaces(state, 'house-redevelopment')
      player.minorPlayed = [CARD_ID]
      player.resources.clay = 3
    })
    let response = session.takeAction(0, 'house-redevelopment')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId === 'wait' && options(response).some(option => option.value === 'clay')) {
      response = session.resolveChoice(0, 'clay')
    }
    response = finish(session, response)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })
  })

  it('negative: without the card seven clay and no reed cannot build a clay room', () => {
    const session = setup(player => {
      player.houseType = 'clay'
      player.resources.clay = 7
    })
    const response = session.takeAction(0, 'farm-expansion')
    const built = response.ok && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'
      ? options(response).some(option => option.labelKey === 'actions.construct.name' && !option.disabled)
      : response.ok && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'farm-select'
        && session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }).ok
    expect(built).toBe(false)
    expect(session.getState().state.players[0]!.roomTiles).toHaveLength(2)
    expect(session.getState().state.players[0]!.resources.clay).toBe(7)
  })
})
