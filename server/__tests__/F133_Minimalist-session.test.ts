import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F133_Minimalist'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6133,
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

describe('F133 Minimalist', () => {
  it.each([
    { minors: [], majors: [], points: 9 },
    { minors: ['A054_Credit'], majors: [], points: 6 },
    { minors: ['A054_Credit'], majors: ['Major_Fireplace2'], points: 4 },
    { minors: ['A054_Credit', 'A016_RammedClay'], majors: ['Major_Fireplace2'], points: 2 },
  ])('positive: $points points with $minors.length minors and $majors.length majors', ({ minors, majors, points }) => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = [...minors]
      player.improvements = [...majors]
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(points)
  })

  it('positive: Potter counts as a Pottery major improvement', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID, 'H140_Potter']
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(6)
  })

  it('negative: four improvements or the card in hand score nothing', () => {
    const four = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['A054_Credit', 'A016_RammedClay', 'D075_WoodField']
      player.improvements = ['Major_Fireplace2']
    }).getState()
    expect(bonusScore(four, CARD_ID)).toBe(0)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
    }).getState()
    expect(bonusScore(inHand, CARD_ID)).toBe(0)
  })
})
