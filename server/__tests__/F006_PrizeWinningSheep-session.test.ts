import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F006_PrizeWinningSheep'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6006,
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

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const withSheep = (sheep: number) => setup(player => {
  player.minorHand = [CARD_ID]
  player.resources.sheep = sheep
  player.houseAnimals = sheep ? { '1-0': 'sheep' } : {}
})

const play = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  const branch = gains(response).find(entry => entry.value.startsWith('action-improvement-'))
  if (branch) response = choose(session, response, branch.value)
  return gains(response).some(entry => entry.value === CARD_ID) ? choose(session, response, CARD_ID) : response
}

describe('F006 Prize Winning Sheep', () => {
  it.each(['wood', 'clay', 'reed', 'stone'])('positive: with one sheep it gives the chosen %s and passes to the left', material => {
    const session = withSheep(1)
    const offer = play(session)
    expect(gains(offer)).toHaveLength(4)
    expect(gains(offer).some(entry => entry.value === '__skip__')).toBe(false)

    const response = pick(session, offer, { [material]: 1 })
    expect(response.state.players[0]!.resources)
      .toMatchObject({ wood: 0, clay: 0, reed: 0, stone: 0, sheep: 1, [material]: 1 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: without a sheep it cannot be played', () => {
    const response = withSheep(0).takeAction(0, 'meeting-place')
    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[1]!.minorHand).not.toContain(CARD_ID)
  })
})
