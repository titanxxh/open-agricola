import { afterEach, describe, expect, it } from 'vitest'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import type { CardListenerContext } from '../../shared/cards/card-listeners'
import { gainLeaf } from '../../shared/cards/helpers/pay-gain-node'
import type { ActionFlow, GameState } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { findActionSpaceById } from '../../shared/domain/space'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = '__TEST_draw_then_continue__'
const MONK = 'CFL034_FranciscanMonk'
const PLACEHOLDER = '__test_placeholder__'
const DECK = ['A119_FirewoodCollector', 'A131_CraftTeacher']
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const draw: ActionFlow = {
  type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: CARD, actionContext: { cardType: 'occupation', count: 1 },
}

function game(configure?: (state: GameState) => void) {
  const session = createWorkSession({ seed: 62, configure(state) {
    for (const player of state.players) {
      player.minorHand = [PLACEHOLDER]
      player.occupationHand = [PLACEHOLDER]
      player.minorPlayed = []
      player.occupationPlayed = []
    }
    state.ordinaryCardDecks.occupation = [...DECK]
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

function afterDayLaborer(session: GameSession, continuation: (context: CardListenerContext) => ActionFlow) {
  const state = session.getState().state
  state.players[0]!.minorPlayed = [CARD]
  expect(session.loadState(state).ok).toBe(true)
  session.withCtx(() => requireActiveCardRegistry('mandatory continuation probe test').registerListener({
    id: CARD,
    cardIds: [CARD],
    mandatory: true,
    actionSpaces: ['day-laborer'],
    phases: ['immediatelyAfter'],
    handler: context => ({ sourceCard: CARD, flow: { type: 'seq', children: [draw, continuation(context)] } }),
  }))
}

function addGuest(session: GameSession) {
  const state = session.getState().state
  state.players[0]!.guests = [{ id: 'guest:1', sourceCardId: 'CI073_Guest', round: state.round }]
  expect(session.loadState(state).ok).toBe(true)
}

const optionValues = (response: SessionResponse) => getChoiceOptions(response).map(option => option.value)

function expectDrawn(response: SessionResponse) {
  expect(response.ok, response.error).toBe(true)
  expect(response.state.players[0]!.occupationHand).toEqual([PLACEHOLDER, DECK[0]])
}

describe('mandatory continuation probe after a draw', () => {
  it('sends a Guest whose dispatch is still pending when the draw is reported', () => {
    const session = game()
    afterDayLaborer(session, () => ({
      type: 'leaf', actionId: 'place-farmer', sourceCard: CARD,
      actionContext: { workerSource: { kind: 'guest', guestId: 'guest:1' } },
    }))
    addGuest(session)
    expect(optionValues(session.getState())).toContain('seq-place-farmer-1')
    const targets = session.resolveChoice(0, 'seq-place-farmer-1')
    expect(targets.ok, targets.error).toBe(true)

    const dispatch = session.resolveChoice(0, 'day-laborer')
    expectDrawn(dispatch)
    expect(dispatch.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, sourceCard: CARD })
    expect(optionValues(dispatch)).toContain('forest')
    expect(optionValues(dispatch)).not.toContain('day-laborer')

    const placed = session.resolveChoice(0, 'forest')
    expect(placed.ok, placed.error).toBe(true)
    expect(findActionSpaceById(placed.state, 'forest')!.takenBy).toContainEqual(
      expect.objectContaining({ playerId: placed.state.players[0]!.id, workerId: 'guest:1', guest: true }),
    )
  })

  it('uses a linked action space with the same person after the draw', () => {
    const session = game()
    afterDayLaborer(session, ({ actionSpaceUse }) => ({
      type: 'leaf', actionId: 'use-linked-space', sourceCard: CARD,
      params: { targetSpaceId: 'grain-seeds', ...actionSpaceUse!.personUse! },
    }))
    const grain = session.state.players[0]!.resources.grain

    const used = session.takeAction(0, 'day-laborer')
    expectDrawn(used)
    expect(used.state.players[0]!.resources.grain).toBe(grain + 1)
    expect(findActionSpaceById(used.state, 'grain-seeds')!.takenBy).toEqual([{
      playerId: used.state.players[0]!.id, workerId: '1',
      synthetic: { kind: 'linked-occupancy', linkedWorkerId: '1', sourceCard: CARD },
    }])
  })

  it('hides and refuses a CFL034 exchange at the Guest dispatch prompt', () => {
    const session = game(state => {
      const owner = state.players[0]!
      owner.occupationPlayed = [MONK]
      owner.minorHand = ['A016_RammedClay', 'C004_WritingBoards']
    })
    const state = session.getState().state
    state.players[0]!.guests = [
      { id: 'guest:1', sourceCardId: 'CI073_Guest', round: state.round },
      { id: 'guest:2', sourceCardId: 'CZ314_Keg', round: state.round },
    ]
    for (const player of state.players) markAllWorkersUsed(state, player)
    expect(session.loadState(state).ok).toBe(true)
    const second = getChoiceOptions(session.getState())[1]!
    const dispatch = session.resolveChoice(0, second.value)
    expect(dispatch.ok, dispatch.error).toBe(true)
    expect(dispatch.interaction.stateId).toBe('wait')
    expect(dispatch.interaction.stateId === 'wait' && dispatch.interaction.anytimeActions.map(action => action.id))
      .not.toContain(`${MONK}-exchange`)

    const refused = assertRejectedUnchanged(session, () => session.takeAnytimeAction(0, `${MONK}-exchange`))
    expect(refused.error).toBe('anytime action unavailable while a required step is unfinished')
  })

  it('leaves a draw with no placement after it unchanged', () => {
    const session = game()
    afterDayLaborer(session, () => gainLeaf(CARD, { food: 1 }))
    const food = session.state.players[0]!.resources.food

    const drawn = session.takeAction(0, 'day-laborer')
    expectDrawn(drawn)
    expect(drawn.state.players[0]!.resources.food).toBe(food + 2 + 1)
    expect(drawn.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
  })
})
