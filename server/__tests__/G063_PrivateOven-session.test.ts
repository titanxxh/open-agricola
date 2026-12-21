import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G063_PrivateOven'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7063,
    configure: state => {
      state.availableMajorImprovements = []
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.stableTiles = []
        Object.assign(player.resources, { food: 0, clay: 0, stone: 0, grain: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const minorOffered = (response: SessionResponse, cardId: string) =>
  options(response).some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))

const inHand = (stables: number) => setup(player => {
  player.minorHand = [CARD_ID]
  player.stableTiles = [{ row: 0, col: 4 }].slice(0, stables)
  Object.assign(player.resources, { clay: 2, stone: 1, grain: 2 })
})

describe('G063 Private Oven', () => {
  it('positive: with a stable it is played and may immediately bake one grain into five food', () => {
    const session = inHand(1)
    let response = playImprovement(session, CARD_ID, 'meeting-place')
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 0, stone: 0 })

    const accept = options(response).find(option => option.value !== '__skip__')
    expect(accept).toBeDefined()
    response = session.resolveChoice(0, accept!.value)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 5 })
  })

  it('negative: the immediate bake may be declined', () => {
    const session = inHand(1)
    playImprovement(session, CARD_ID, 'meeting-place')
    const response = session.resolveChoice(0, '__skip__')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 2, food: 0 })
  })

  it('negative: without a stable the prerequisite rejects the card', () => {
    const session = inHand(0)
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ clay: 2, stone: 1, grain: 2 })
  })
})
