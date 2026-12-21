import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { familySize } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G085_Alumnus'
const OTHERS = [
  'A101_CookeryOutfitter', 'C135_Constable', 'E117_PipeSmoker', 'B091_AssistantTiller', 'E113_Godmother', 'D105_Sculptor',
]
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7085,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'wish-children')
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

describe('G085 Alumnus', () => {
  it('positive: with seven occupations the card houses a newborn in a full two-room house', () => {
    const response = setup(player => { player.occupationPlayed = [CARD_ID, ...OTHERS] }).takeAction(0, 'wish-children')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.rooms).toBe(2)
    expect(familySize(response.state.players[0]!)).toBe(3)
  })

  it('positive: an occupation another card counts as played reaches the seventh', () => {
    const response = setup(player => {
      player.occupationPlayed = [CARD_ID, ...OTHERS.slice(0, 5)]
      player.extraOccupationsFromCards = ['D105_Sculptor']
    }).takeAction(0, 'wish-children')
    expect(response.ok, response.error).toBe(true)
    expect(familySize(response.state.players[0]!)).toBe(3)
  })

  it('negative: with six occupations the full house blocks Family Growth', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID, ...OTHERS.slice(0, 5)] })
    const response = session.takeAction(0, 'wish-children')
    expect(response.ok).toBe(false)
    expect(familySize(session.state.players[0]!)).toBe(2)
  })
})
