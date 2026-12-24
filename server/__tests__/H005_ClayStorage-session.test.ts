import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H005_ClayStorage'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8005,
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

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const withClay = (clay: number) => setup(player => {
  player.minorHand = [CARD_ID]
  Object.assign(player.resources, { clay, food: 1 })
})

const play = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  const options = () => response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  const branch = options().find(option => option.value.startsWith('action-improvement-'))
  if (branch) response = choose(session, response, branch.value)
  return options().some(option => option.value === CARD_ID) ? choose(session, response, CARD_ID) : response
}

describe('H005 Clay Storage', () => {
  it.each([0, 1, 2])('positive: with %i clay it fills the supply to three and passes to the left', clay => {
    const session = withClay(clay)
    const response = play(session)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 3, food: 0 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[1]!.resources.clay).toBe(0)
  })

  it('negative: with three clay it cannot be played', () => {
    const response = withClay(3).takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.clay).toBe(3)
  })
})
