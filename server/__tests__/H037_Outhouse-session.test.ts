import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playImprovement } from './_helpers/card-play-lifecycle'

const CARD_ID = 'H037_Outhouse'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8037,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0 })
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

describe('H037 Outhouse', () => {
  it('positive: with an opponent who has fewer than two occupations it is played for its cost', () => {
    const session = setup((player, state) => {
      player.minorHand = [CARD_ID]
      player.occupationPlayed = ['B148_PetBroker', 'C135_Constable', 'E163_Patroness']
      Object.assign(player.resources, { wood: 1, clay: 1 })
      state.players[1]!.occupationPlayed = ['C139_BasketmakersWife']
    })
    const response = playImprovement(session, CARD_ID, 'meeting-place')

    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 0 })
  })

  it('negative: when every opponent has two occupations the card is not offered', () => {
    const session = setup((player, state) => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { wood: 1, clay: 1 })
      state.players[1]!.occupationPlayed = ['C139_BasketmakersWife', 'E163_Patroness']
    })
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
