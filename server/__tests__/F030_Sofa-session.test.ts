import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6030,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const score = (response: SessionResponse, cardId: string) => {
  expect(response.ok, response.error).toBe(true)
  return bonusScore(response, cardId)
}

const CARD_ID = 'F030_Sofa'
const ROOMS = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 0, col: 1 }]

const withRooms = (rooms: number, played = true) => setup(player => {
  if (played) player.minorPlayed = [CARD_ID]
  player.rooms = rooms
  player.roomTiles = ROOMS.slice(0, rooms)
})

describe('F030 Sofa', () => {
  it.each([
    { rooms: 2, expected: 4 },
    { rooms: 3, expected: 2 },
  ])('positive: a house of $rooms rooms scores $expected bonus points', ({ rooms, expected }) => {
    expect(score(withRooms(rooms).getState(), CARD_ID)).toBe(expected)
  })

  it('negative: four rooms or the card in hand score nothing', () => {
    expect(score(withRooms(4).getState(), CARD_ID)).toBe(0)
    expect(score(withRooms(2, false).getState(), CARD_ID)).toBe(0)
  })
})
