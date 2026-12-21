import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H001_ClayHouseExtension'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8001,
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

const minorOffered = (response: SessionResponse, cardId: string) =>
  options(response).some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))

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

const clayHouse = (player: PlayerState) => {
  player.minorHand = [CARD_ID]
  player.houseType = 'clay'
  Object.assign(player.resources, { clay: 4, reed: 1 })
}

describe('H001 Clay House Extension', () => {
  it('positive: paying four clay and one reed adds one free clay room and passes the card on', () => {
    const session = setup(clayHouse)
    const played = playPassingMinor(session)
    expect(played.ok, played.error).toBe(true)
    expect(played.interaction.stateId === 'wait' && played.interaction.request.kind).toBe('farm-select')
    expect(played.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })

    const response = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] })

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.roomTiles).toHaveLength(3)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, reed: 0 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: a second room beyond the one granted is rejected', () => {
    const session = setup(clayHouse)
    playPassingMinor(session)
    const response = session.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }, { row: 0, col: 1 }] })

    expect(response.ok).toBe(false)
    expect(response.state.players[0]!.roomTiles).toHaveLength(2)
  })

  it('negative: in a wooden house the card is not offered', () => {
    const session = setup(player => {
      clayHouse(player)
      player.houseType = 'wood'
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 4, reed: 1 })
  })
})
