import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G007_BarkBreads'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7007,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0 })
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

const exchangeOption = (response: SessionResponse, wood: number) => options(response).find(option =>
  JSON.stringify(option.effectPreview ?? {}).includes(`"resourcesPaid":{"wood":${wood}}`))

describe('G007 Bark Breads', () => {
  it('positive: gives two food, then exchanges two wood for two more food, and passes the card on', () => {
    const session = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 4
    })
    let response = playPassingMinor(session)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 3, food: 2 })
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
    expect(options(response).map(option => option.value)).toContain('__skip__')

    const two = exchangeOption(response, 2)
    expect(two, JSON.stringify(response.interaction)).toBeDefined()
    response = session.resolveChoice(0, two!.value)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, food: 4 })
    expect(response.state.players[0]!.minorPlayed).not.toContain(CARD_ID)
  })

  it('negative: declining the exchange keeps the wood, and with no wood left nothing is offered', () => {
    const declined = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 3
    })
    playPassingMinor(declined)
    const skipped = declined.resolveChoice(0, '__skip__')
    expect(skipped.ok, skipped.error).toBe(true)
    expect(skipped.state.players[0]!.resources).toMatchObject({ wood: 2, food: 2 })

    const noWood = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 1
    })
    const response = playPassingMinor(noWood)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, food: 2 })
    expect(exchangeOption(response, 1)).toBeUndefined()
    expect(response.state.players[1]!.minorHand).toContain(CARD_ID)
  })
})
