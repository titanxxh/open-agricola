import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { choose, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'G095_CactusLover'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7095,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.stableTiles = []
        Object.assign(player.resources, { food: 5, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      state.players[0]!.occupationHand = [CARD_ID]
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const offersCard = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && response.interaction.sourceCard === CARD_ID
  && response.interaction.promptKey === 'ui.interactionOptionalAction'

const accept = (session: GameSession, response: SessionResponse) => {
  expect(offersCard(response), JSON.stringify(response.interaction)).toBe(true)
  const option = response.interaction.stateId === 'wait'
    ? response.interaction.request.options?.find(candidate => candidate.value !== '__skip__') : undefined
  return choose(session, response, option!.value)
}

describe('G095 Cactus Lover', () => {
  it('positive: two stables allow a major and a minor improvement at their printed costs', () => {
    const session = setup(player => {
      player.stableTiles = [{ row: 0, col: 3 }, { row: 0, col: 4 }]
      player.minorHand = ['A054_Credit']
      player.resources.clay = 4
    })
    const fireplace = choose(session, accept(session, playOccupation(session, CARD_ID)), 'Major_Fireplace1')
    expect(fireplace.state.players[0]!.improvements).toContain('Major_Fireplace1')
    expect(fireplace.state.players[0]!.resources.clay).toBe(2)
    const response = choose(session, accept(session, fireplace), 'A054_Credit')
    expect(response.state.players[0]!.minorPlayed).toContain('A054_Credit')
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(offersCard(response)).toBe(false)
  })

  it('negative: declining builds nothing, and without stables nothing is offered', () => {
    const session = setup(player => {
      player.stableTiles = [{ row: 0, col: 3 }]
      player.resources.clay = 4
    })
    const offer = playOccupation(session, CARD_ID)
    expect(offersCard(offer)).toBe(true)
    const declined = choose(session, offer, '__skip__')
    expect(declined.state.players[0]!.improvements).toEqual([])
    expect(declined.state.players[0]!.resources.clay).toBe(4)
    expect(offersCard(declined)).toBe(false)

    const none = playOccupation(setup(player => { player.resources.clay = 4 }), CARD_ID)
    expect(none.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(offersCard(none)).toBe(false)
    expect(none.state.players[0]!.improvements).toEqual([])
  })
})
