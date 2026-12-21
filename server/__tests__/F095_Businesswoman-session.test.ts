import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F095_Businesswoman'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6095,
    configure: state => {
      state.availableMajorImprovements = ['Major_Fireplace1', 'Major_Well']
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? [] : []

const accept = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionOptionalAction', sourceCard: CARD_ID })
  return session.resolveChoice(0, options(response).find(option => option.value !== '__skip__')!.value)
}

const build = (session: GameSession, response: SessionResponse, cardId: string) => {
  expect(response.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionChooseImprovement' })
  expect(options(response).map(option => option.value)).toContain(cardId)
  return session.resolveChoice(0, cardId)
}

const improvementPrompt = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && (response.interaction.promptKey === 'ui.interactionChooseImprovement'
    || (response.interaction.promptKey === 'ui.interactionOptionalAction' && response.interaction.sourceCard === CARD_ID))

describe('F095 Businesswoman', () => {
  it('positive: builds a major and a minor improvement by paying their costs', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.minorHand = ['A016_RammedClay']
      player.resources.clay = 2
    })
    let response = accept(session, playOccupation(session, CARD_ID))
    response = build(session, response, 'Major_Fireplace1')
    expect(response.state.players[0]!.improvements).toContain('Major_Fireplace1')
    response = accept(session, response)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.improvements).toEqual(['Major_Fireplace1'])
    expect(response.state.players[0]!.minorPlayed).toEqual(['A016_RammedClay'])
    expect(response.state.players[0]!.resources.clay).toBe(1)
    expect(improvementPrompt(response)).toBe(false)
  })

  it('positive: can stop after one improvement', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.minorHand = ['A016_RammedClay']
      player.resources.clay = 2
    })
    const built = build(session, accept(session, playOccupation(session, CARD_ID)), 'A016_RammedClay')
    expect(built.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionOptionalAction', sourceCard: CARD_ID })
    const response = session.resolveChoice(0, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toEqual(['A016_RammedClay'])
    expect(response.state.players[0]!.improvements).toEqual([])
    expect(response.state.players[0]!.resources.clay).toBe(3)
  })

  it('negative: declining builds nothing, and nothing affordable means no offer', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.clay = 2
    })
    const offer = playOccupation(session, CARD_ID)
    expect(improvementPrompt(offer)).toBe(true)
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.improvements).toEqual([])
    expect(response.state.players[0]!.resources.clay).toBe(2)

    const poor = setup(player => { player.occupationHand = [CARD_ID] })
    const played = playOccupation(poor, CARD_ID)
    expect(played.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(improvementPrompt(played)).toBe(false)
  })
})
