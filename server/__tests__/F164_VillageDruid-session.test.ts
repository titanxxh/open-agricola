import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F164_VillageDruid'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6164,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('F164 Village Druid', () => {
  it('positive: playing an occupation after this one gives one sheep', () => {
    const response = playOccupation(setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.occupationHand = ['A104_WoodHarvester']
      player.resources.food = 1
    }), 'A104_WoodHarvester')
    expect(response.state.players[0]!.occupationPlayed).toContain('A104_WoodHarvester')
    expect(response.state.players[0]!.resources.sheep).toBe(1)
  })

  it('negative: playing this card itself and an opponent\'s occupation give no sheep', () => {
    const itself = playOccupation(setup(player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(itself.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(itself.state.players[0]!.resources.sheep).toBe(0)

    const opponent = playOccupation(setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.occupationHand = ['A104_WoodHarvester']
    }), 'A104_WoodHarvester', 1)
    expect(opponent.state.players.map(player => player.resources.sheep)).toEqual([0, 0])
  })
})
