import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G032_LargeFlock'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7032,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, reed: 0, sheep: 0, boar: 0, cattle: 0 })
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

const withSheep = (sheep: number, round: number) => setup((player, state) => {
  state.round = round
  player.minorHand = [CARD_ID]
  player.resources.reed = 1
  player.resources.sheep = sheep
  player.pastures = [{ id: 'flock-pasture', tiles: [{ row: 0, col: 3 }, { row: 0, col: 4 }], animalType: 'sheep', animalCount: sheep }]
})

describe('G032 Large Flock', () => {
  it.each([
    { round: 4, expected: 6 },
    { round: 8, expected: 4 },
    { round: 14, expected: 1 },
  ])('positive: played in round $round it scores $expected bonus points, one per harvest left', ({ round, expected }) => {
    const session = withSheep(4, round)
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.reed).toBe(0)
    expect(bonusScore(response, CARD_ID)).toBe(expected)
  })

  it('negative: with three sheep the prerequisite rejects the card', () => {
    const session = withSheep(3, 4)
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })
})
