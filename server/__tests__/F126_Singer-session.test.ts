import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F126_Singer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6126,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 10, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const gains = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? (response.interaction.request.options ?? []).map(option => ({ value: option.value, gained: option.effectPreview?.resourcesGained }))
  : []

const pick = (session: GameSession, response: SessionResponse, gained: Record<string, number>) => {
  const option = gains(response).find(entry => JSON.stringify(entry.gained) === JSON.stringify(gained))
  expect(option, JSON.stringify(response.interaction)).toBeDefined()
  return session.resolveChoice(0, option!.value)
}

describe('F126 Singer', () => {
  it('positive: one choice among the ten pairs gives two of the same building resource', () => {
    const session = setup(player => { player.occupationHand = [CARD_ID] })
    const offer = playOccupation(session, CARD_ID)
    expect(offer.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(gains(offer)).toHaveLength(10)
    expect(gains(offer).some(entry => entry.value === '__skip__')).toBe(false)

    const response = pick(session, offer, { stone: 2 })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 2 })
  })

  it('positive: two different building resources', () => {
    const session = setup(player => { player.occupationHand = [CARD_ID] })
    const response = pick(session, playOccupation(session, CARD_ID), { clay: 1, reed: 1 })
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 1, reed: 1, stone: 0 })
  })

  it('negative: playing another occupation with the card already in play gives nothing', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.occupationHand = ['A123_FrameBuilder']
    })
    const response = playOccupation(session, 'A123_FrameBuilder')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain('A123_FrameBuilder')
    expect(gains(response).some(entry => entry.gained?.stone)).toBe(false)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0 })
  })
})
