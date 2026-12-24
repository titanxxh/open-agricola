import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD_ID = 'F155_ArtDirector'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6155,
    options: { playerCount: 4 },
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

const gains = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? (response.interaction.request.options ?? []).map(option => ({ value: option.value, gained: option.effectPreview?.resourcesGained }))
  : []

const pick = (session: GameSession, response: SessionResponse, gained: Record<string, number>) => {
  const option = gains(response).find(entry => Object.entries(gained).every(([key, amount]) => entry.gained?.[key as 'food'] === amount))
  expect(option, JSON.stringify(response.interaction)).toBeDefined()
  const next = session.resolveChoice(0, option!.value)
  expect(next.ok, next.error).toBe(true)
  return next
}

describe('F155 Art Director', () => {
  it.each(['wood', 'clay', 'reed', 'stone'])('positive: Traveling Players gives one additional food and the chosen %s', material => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const offer = session.takeAction(0, 'traveling-players')
    expect(offer.ok, offer.error).toBe(true)
    expect(gains(offer)).toHaveLength(4)

    const response = pick(session, offer, { food: 1, [material]: 1 })
    expect(response.state.players[0]!.resources)
      .toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0, food: 2, [material]: 1 })
  })

  it('negative: Fishing, an opponent\'s use and the card in hand give nothing', () => {
    const fishing = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'fishing')
    expect(fishing.ok, fishing.error).toBe(true)
    expect(gains(fishing)).toEqual([])
    expect(fishing.state.players[0]!.resources.food).toBe(1)

    const opponent = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
    }).takeAction(1, 'traveling-players')
    expect(opponent.ok, opponent.error).toBe(true)
    expect(opponent.state.players[1]!.resources.food).toBe(1)
    expect(opponent.state.players[0]!.resources.food).toBe(0)

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'traveling-players')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(inHand.state.players[0]!.resources.food).toBe(1)
  })
})
