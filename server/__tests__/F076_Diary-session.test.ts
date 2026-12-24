import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F076_Diary'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6076,
    configure: state => {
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

describe('F076 Diary', () => {
  it('positive: playing an occupation gives one wood', () => {
    const response = playOccupation(setup(player => {
      player.minorPlayed = [CARD_ID]
      player.occupationHand = ['A104_WoodHarvester']
    }), 'A104_WoodHarvester')
    expect(response.state.players[0]!.occupationPlayed).toContain('A104_WoodHarvester')
    expect(response.state.players[0]!.resources.wood).toBe(1)
  })

  it('negative: an opponent\'s occupation and the card in hand give nothing', () => {
    const opponent = playOccupation(setup((player, state) => {
      player.minorPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
      state.players[1]!.occupationHand = ['A104_WoodHarvester']
    }), 'A104_WoodHarvester', 1)
    expect(opponent.state.players[1]!.occupationPlayed).toContain('A104_WoodHarvester')
    expect(opponent.state.players.map(player => player.resources.wood)).toEqual([0, 0])

    const inHand = playOccupation(setup(player => {
      player.minorHand = [CARD_ID]
      player.occupationHand = ['A104_WoodHarvester']
    }), 'A104_WoodHarvester')
    expect(inHand.state.players[0]!.resources.wood).toBe(0)
  })
})
