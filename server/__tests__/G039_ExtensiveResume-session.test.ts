import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G039_ExtensiveResume'
const OCCUPATIONS = ['A100_Curator', 'A101_CookeryOutfitter', 'A102_Grocer', 'A103_Portmonger', 'A104_WoodHarvester', 'A105_BarrowPusher', 'A106_SlurrySpreader']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7039,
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

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const scoreWith = (occupations: number) => {
  const session = setup(player => {
    player.minorPlayed = [CARD_ID]
    player.occupationPlayed = OCCUPATIONS.slice(0, occupations)
  })
  const response = session.getState()
  expect(response.ok, response.error).toBe(true)
  return bonusScore(response, CARD_ID)
}

describe('G039 Extensive Resume', () => {
  it('positive: is played for free with no occupations', () => {
    const session = setup(player => { player.minorHand = [CARD_ID] })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })

  it.each([
    { occupations: 5, expected: 1 },
    { occupations: 6, expected: 2 },
    { occupations: 7, expected: 3 },
  ])('positive: $occupations occupations score $expected bonus points', ({ occupations, expected }) => {
    expect(scoreWith(occupations)).toBe(expected)
  })

  it('negative: four occupations score nothing and one occupation blocks playing it', () => {
    expect(scoreWith(4)).toBe(0)

    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = OCCUPATIONS.slice(0, 1)
    })
    const response = session.takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
