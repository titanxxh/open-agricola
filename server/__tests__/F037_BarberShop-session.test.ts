import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6037,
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

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const CARD_ID = 'F037_BarberShop'

const bonus = (response: SessionResponse) => response.scores?.[0]?.categories.find(category => category.key === 'cardBonusVp')
  ?.entries.find(entry => entry.type === 'bonus' && entry.cardId === CARD_ID)?.score ?? 0

describe('F037 Barber Shop', () => {
  it.each([
    { round: 1, expected: 6 },
    { round: 8, expected: 4 },
    { round: 14, expected: 1 },
  ])('positive: played in round $round gives $expected points for the remaining harvests', ({ round, expected }) => {
    const session = setup((player, state) => {
      state.round = round
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood: 3, reed: 1 })
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, reed: 0 })
    expect(bonus(response)).toBe(expected)
  })

  it('negative: without the reed it cannot be played and gives no points', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood: 3 })
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(bonus(response)).toBe(0)
  })
})
