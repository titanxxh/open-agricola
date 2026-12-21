import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'H137_Turner'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 8137,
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

describe('H137 Turner', () => {
  it('positive: played for three wood', () => {
    const session = setup(player => { player.occupationHand = [CARD_ID] })
    const response = playOccupation(session, CARD_ID)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.wood).toBe(3)
    expect(response.state.players[1]!.resources.wood).toBe(0)
  })

  it('positive: turns each wood into one food at any time', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 3
    })
    const menu = session.takeAnytimeAction(0, 'exchange')
    expect(menu.ok, menu.error).toBe(true)
    const option = options(menu).find(candidate => candidate.sourceCard === CARD_ID)
    expect(option, JSON.stringify(options(menu))).toBeDefined()
    const response = session.resolveChoice(0, `bulk:${option!.value.split(':')[1]}=2`)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, food: 2 })
  })

  it('negative: in hand it offers no wood conversion', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = 2
    })
    expect(anytimeExchangeSources(session.getState())).not.toContain(CARD_ID)
  })
})
