import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6004,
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

const minorOffered = (response: SessionResponse, cardId: string) => {
  const options = response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []
  return options.some(option => option.value === cardId
    || JSON.stringify(option.effectPreview ?? {}).includes(`minorImprovements.${cardId}.name`))
}

const CARD_ID = 'F004_ExtraEffort'
const FIREPLACE = 'Major_Fireplace1'

const playExtraEffort = (session: GameSession) => {
  let response = session.takeAction(0, 'meeting-place')
  expect(response.ok, response.error).toBe(true)
  const inHand = () => response.state.players[0]!.minorHand.includes(CARD_ID)
  if (inHand() && response.interaction.stateId === 'wait') {
    const branch = response.interaction.request.options?.find(option => option.value.startsWith('action-improvement-'))
    if (branch) response = choose(session, response, branch.value)
  }
  return inHand() ? choose(session, response, CARD_ID) : response
}

const optionValues = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options?.map(option => option.value) ?? [] : []

const buildFireplace = (session: GameSession, start: SessionResponse) => {
  let response = start
  const built = () => response.state.players[0]!.improvements.includes(FIREPLACE)
  for (let depth = 0; depth < 3 && !built() && !optionValues(response).includes(FIREPLACE); depth += 1) {
    const enter = optionValues(response).find(value => value !== '__skip__' && value !== 'cancel')
    expect(enter, JSON.stringify(response.interaction)).toBeDefined()
    response = choose(session, response, enter!)
  }
  return built() ? response : choose(session, response, FIREPLACE)
}

const configure = (food: number) => (player: PlayerState, state: GameState) => {
  player.minorHand = [CARD_ID]
  Object.assign(player.resources, { food, clay: 2 })
  state.availableMajorImprovements = [FIREPLACE]
}

describe('F004 Extra Effort', () => {
  it('positive: after paying one food the player builds a major improvement at its cost', () => {
    const session = setup(configure(1))
    let response = playExtraEffort(session)
    expect(response.state.players[0]!.resources.food).toBe(0)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(optionValues(response)).toContain('__skip__')

    response = buildFireplace(session, response)

    expect(response.state.players[0]!.improvements).toContain(FIREPLACE)
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, clay: 0 })
    expect(response.state.availableMajorImprovements).not.toContain(FIREPLACE)
  })

  it('negative: declining builds nothing and keeps the clay', () => {
    const session = setup(configure(1))
    let response = playExtraEffort(session)
    response = choose(session, response, '__skip__')

    expect(response.state.players[0]!.improvements).toEqual([])
    expect(response.state.players[0]!.resources).toMatchObject({ food: 0, clay: 2 })
    expect(response.state.availableMajorImprovements).toContain(FIREPLACE)
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })

  it('negative: without the food the card is not offered', () => {
    const session = setup(configure(0))
    const response = session.takeAction(0, 'meeting-place')

    expect(response.ok, response.error).toBe(true)
    expect(minorOffered(response, CARD_ID)).toBe(false)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
