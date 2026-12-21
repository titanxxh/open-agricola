import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'

const CARD_ID = 'F132_HedgeMaster'
const ONE_CELL_FENCES = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6132,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'fencing')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 10, wood: 0, clay: 0, reed: 0, stone: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? [] : []

const commitFences = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'fence' } } })
  return session.commitSelectionChoice(0, { edges: ONE_CELL_FENCES, palisadeEdges: [] })
}

describe('F132 Hedge Master', () => {
  it('positive: playing it offers a Build Fences action that also scores 1 point', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = 4
    })
    let response = playOccupation(session, CARD_ID)
    expect(response.interaction).toMatchObject({ stateId: 'wait', promptKey: 'ui.interactionOptionalAction', sourceCard: CARD_ID })
    response = session.resolveChoice(0, options(response).find(option => option.value !== '__skip__')!.value)
    response = commitFences(session, response)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(response.state.players[0]!.resources.wood).toBe(0)
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('positive: each later fencing action scores 1 point however many fences it builds', () => {
    const session = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 4
    })
    const response = commitFences(session, session.takeAction(0, 'fencing'))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(bonusScore(response, CARD_ID)).toBe(1)
  })

  it('negative: declining the action, or fencing with the card in hand, scores nothing', () => {
    const session = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = 4
    })
    playOccupation(session, CARD_ID)
    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(declined.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(bonusScore(declined, CARD_ID)).toBe(0)

    const inHand = setup(player => {
      player.occupationHand = [CARD_ID]
      player.resources.wood = 4
    })
    const response = commitFences(inHand, inHand.takeAction(0, 'fencing'))
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(bonusScore(response, CARD_ID)).toBe(0)
  })
})
