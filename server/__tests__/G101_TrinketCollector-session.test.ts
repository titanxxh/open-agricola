import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G101_TrinketCollector'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7101,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

describe('G101 Trinket Collector', () => {
  it('positive: scores one point for each improvement in play without printed points', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['A054_Credit', 'A016_RammedClay', 'D075_WoodField']
      player.improvements = ['Major_Fireplace2']
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(2)
  })

  it('negative: improvements with printed points, an opponent\'s improvements and the card in hand score nothing', () => {
    const pointsOnly = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['D075_WoodField']
      player.improvements = ['Major_Fireplace2']
      state.players[1]!.minorPlayed = ['A054_Credit']
    }).getState()
    expect(bonusScore(pointsOnly, CARD_ID)).toBe(0)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      player.minorPlayed = ['A054_Credit']
    }).getState()
    expect(bonusScore(inHand, CARD_ID)).toBe(0)
  })
})
