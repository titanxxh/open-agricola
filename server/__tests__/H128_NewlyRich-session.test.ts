import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H128_NewlyRich'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void = () => {}) => {
  const session = createWorkSession({
    seed: 8128,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0, vegetable: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H128 Newly Rich', () => {
  it('positive: a two-room clay house becomes stone for free and the owner gets a vegetable', () => {
    const response = playOccupation(setup(player => { player.houseType = 'clay' }), CARD_ID)
    expect(response.state.players[0]).toMatchObject({
      houseType: 'stone', resources: { stone: 0, reed: 0, vegetable: 1 },
    })
    expect(response.state.players[1]!.resources.vegetable).toBe(0)
  })

  it('negative: a three-room house gets no renovation and no vegetable', () => {
    const response = playOccupation(setup(player => {
      player.rooms = 3
      player.roomTiles = [...player.roomTiles, { row: 0, col: 1 }]
    }), CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.houseType).toBe('wood')
    expect(response.state.players[0]!.resources.vegetable).toBe(0)
  })
})
