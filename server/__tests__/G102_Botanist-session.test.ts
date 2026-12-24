import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'G102_Botanist'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7102,
    configure: state => {
      state.round = 10
      revealRoundSpaces(state, 'western-quarry', 'eastern-quarry')
      for (const id of ['western-quarry', 'eastern-quarry']) state.actionSpaces.find(space => space.id === id)!.resources.stone = 1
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

describe('G102 Botanist', () => {
  it.each([
    { space: 'western-quarry', crop: 'grain', total: { stone: 1, food: 1, grain: 1, vegetable: 0 } },
    { space: 'eastern-quarry', crop: 'vegetable', total: { stone: 1, food: 1, grain: 0, vegetable: 1 } },
  ])('positive: using $space gives one food and the chosen $crop', ({ space, crop, total }) => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const offer = session.takeAction(0, space)
    expect(offer.ok, offer.error).toBe(true)
    expect(gains(offer)).toHaveLength(2)
    expect(gains(offer).some(entry => entry.value === '__skip__')).toBe(false)

    const response = pick(session, offer, { food: 1, [crop]: 1 })
    expect(response.state.players[0]!.resources).toMatchObject(total)
  })

  it('negative: a clay space, an opponent\'s quarry use and the card in hand give nothing', () => {
    const clay = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'clay-pit')
    expect(clay.ok, clay.error).toBe(true)
    expect(gains(clay)).toEqual([])
    expect(clay.state.players[0]!.resources).toMatchObject({ clay: 1, food: 0 })

    const opponent = setup((player, state) => {
      player.occupationPlayed = [CARD_ID]
      state.currentPlayerIndex = 1
    }).takeAction(1, 'western-quarry')
    expect(opponent.ok, opponent.error).toBe(true)
    expect(opponent.state.players[1]!.resources).toMatchObject({ stone: 1, food: 0 })
    expect(opponent.state.players[0]!.resources.food).toBe(0)

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'western-quarry')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(inHand.state.players[0]!.resources).toMatchObject({ stone: 1, food: 0 })
  })
})
