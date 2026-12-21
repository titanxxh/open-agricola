import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H004_BuildingMaterial'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8004,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

const playPassingMinor = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  const inHand = () => response.state.players[0]!.minorHand.includes(CARD_ID)
  if (inHand() && response.interaction.stateId === 'wait') {
    const branch = options(response).find(option => option.value.startsWith('action-improvement-'))
    if (branch) response = choose(session, response, branch.value)
  }
  return inHand() ? choose(session, response, CARD_ID) : response
}

const pick = (session: GameSession, resource: string) => {
  const response = playPassingMinor(session)
  expect(response.interaction.stateId).toBe('wait')
  const choice = options(response).find(option =>
    (option.effectPreview?.resourcesGained as Record<string, number> | undefined)?.[resource] === 1)
  expect(choice, JSON.stringify(response.interaction)).toBeDefined()
  return session.resolveChoice(response.interaction.playerIndex, choice!.value)
}

describe('H004 Building Material', () => {
  it.each(['wood', 'clay'])('positive: the player chooses %s and the card passes on', resource => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
    })
    const response = pick(session, resource)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources[resource as 'wood' | 'clay']).toBe(1)
    expect(response.state.players[0]!.minorPlayed).not.toContain(CARD_ID)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: the player gets only the chosen good, not both', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
    })
    const response = pick(session, 'wood')

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 0 })
    expect(response.state.players[1]!.resources).toMatchObject({ wood: 0, clay: 0 })
  })
})
