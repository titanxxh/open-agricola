import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { assertRejectedUnchanged } from './_helpers/session-assertions'

const CARD_ID = 'G094_CompostFarmer'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 7094,
    configure: state => {
      state.round = 5
      revealRoundSpaces(state, 'cultivation')
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        player.fields = []
        player.stableTiles = []
        Object.assign(player.resources, { wood: 2, food: 0, grain: 0, vegetable: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const offersCard = (response: SessionResponse) => response.interaction.stateId === 'wait'
  && (response.interaction.sourceCard === CARD_ID
    || (response.interaction.request.options ?? []).some(option => option.sourceCard === CARD_ID || option.value === CARD_ID))

const acceptStable = (session: GameSession, response: SessionResponse) => {
  expect(offersCard(response), JSON.stringify(response.interaction)).toBe(true)
  const accept = response.interaction.stateId === 'wait'
    ? response.interaction.request.options?.find(option => option.value !== '__skip__') : undefined
  const selecting = session.resolveChoice(0, accept!.value)
  expect(selecting.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'farm-select' } })
  return selecting
}

describe('G094 Compost Farmer', () => {
  it('positive: Farmland lets the owner build exactly one stable for one wood before plowing', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    acceptStable(session, session.takeAction(0, 'farmland'))
    assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { stables: [{ row: 0, col: 3 }, { row: 0, col: 4 }] }))
    const built = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 4 }] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.stableTiles).toEqual([{ row: 0, col: 4 }])
    expect(built.state.players[0]!.resources.wood).toBe(1)
  })

  it('positive: Cultivation also offers the stable', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    acceptStable(session, session.takeAction(0, 'cultivation'))
    const built = session.commitSelectionChoice(0, { stables: [{ row: 0, col: 4 }] })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.stableTiles).toHaveLength(1)
    expect(built.state.players[0]!.resources.wood).toBe(1)
  })

  it('negative: declining, another space, no wood and the card in hand build no stable', () => {
    const session = setup(player => { player.occupationPlayed = [CARD_ID] })
    const offer = session.takeAction(0, 'farmland')
    expect(offersCard(offer)).toBe(true)
    const declined = session.resolveChoice(0, '__skip__')
    expect(declined.ok, declined.error).toBe(true)
    expect(declined.state.players[0]!.stableTiles).toHaveLength(0)
    expect(declined.state.players[0]!.resources.wood).toBe(2)

    const other = setup(player => { player.occupationPlayed = [CARD_ID] }).takeAction(0, 'day-laborer')
    expect(other.ok, other.error).toBe(true)
    expect(offersCard(other)).toBe(false)

    const broke = setup(player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.wood = 0
    }).takeAction(0, 'farmland')
    expect(broke.ok, broke.error).toBe(true)
    expect(offersCard(broke)).toBe(false)

    const inHand = setup(player => { player.occupationHand = [CARD_ID] }).takeAction(0, 'farmland')
    expect(inHand.ok, inHand.error).toBe(true)
    expect(offersCard(inHand)).toBe(false)
  })
})
