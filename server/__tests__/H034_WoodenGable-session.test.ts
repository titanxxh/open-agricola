import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { setActiveWorkerCount } from '../../shared/domain/player'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H034_WoodenGable'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8034,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('H034 Wooden Gable', () => {
  it('positive: two people in two rooms score three bonus points', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 2
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(response.state.players[0]!.roomTiles).toHaveLength(2)
    expect(bonusScore(response, CARD_ID)).toBe(3)
  })

  it('positive: a third person housed by Alumnus leaves one person in each of two rooms', () => {
    const response = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.occupationPlayed = ['G085_Alumnus', 'A101_CookeryOutfitter', 'C135_Constable', 'E117_PipeSmoker', 'B091_AssistantTiller', 'E113_Godmother', 'D105_Sculptor']
      setActiveWorkerCount(player, 3)
    }).getState()
    expect(response.state.players[0]!.roomTiles).toHaveLength(2)
    expect(bonusScore(response, CARD_ID)).toBe(3)
  })

  it('negative: three people in two rooms without extra housing score nothing', () => {
    const response = setup(player => {
      player.minorPlayed = [CARD_ID]
      setActiveWorkerCount(player, 3)
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })

  it('negative: with an empty third room it scores nothing', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.roomTiles = [...player.roomTiles, { row: 0, col: 0 }]
      player.rooms = player.roomTiles.length
    })
    const response = session.getState()
    expect(response.state.players[0]!.roomTiles).toHaveLength(3)
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })
})
