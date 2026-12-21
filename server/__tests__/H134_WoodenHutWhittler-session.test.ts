import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H134_WoodenHutWhittler'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8134,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5, wood: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H134 Wooden Hut Whittler', () => {
  it('positive: played for one wood and scores one point per wooden room', () => {
    const played = playOccupation(setup(player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(played.state.players[0]!.resources.wood).toBe(1)
    expect(played.state.players[1]!.resources.wood).toBe(0)
    expect(bonusScore(played, CARD_ID)).toBe(2)

    const larger = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.roomTiles = [...player.roomTiles, { row: 0, col: 0 }]
      player.rooms = player.roomTiles.length
    }).getState()
    expect(bonusScore(larger, CARD_ID)).toBe(3)
  })

  it('negative: a clay house scores nothing', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.houseType = 'clay'
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })
})
