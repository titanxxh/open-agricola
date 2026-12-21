import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H007_Alms'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8007,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0 })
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

describe('H007 Alms', () => {
  it('positive: in round 6 it gives five food, one per completed round', () => {
    const session = setup((player, state) => {
      state.round = 6
      player.minorHand = [CARD_ID]
    })
    const response = playPassingMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(5)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: in round 1 no round is completed, so it gives nothing', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
    })
    const response = playPassingMinor(session)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: with an occupation the card is not offered', () => {
    const session = setup((player, state) => {
      state.round = 6
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['B148_PetBroker']
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })
})
