import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { jumpLeaf } from '../../shared/cards/helpers/jump-leaf'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { confirmNextPlayer } from './_helpers/pending-confirms'

const CARD = 'TEST_2302_WorkerlessUse'

describe('a card uses an action space without a person only where a person could enter', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

  const setup = (target: string, configure?: (state: GameState) => void, options?: InitialStateOptions) => {
    const session = createWorkSession({
      seed: 42,
      options,
      configure: (state) => {
        state.currentPlayerIndex = 0
        state.players[0]!.minorPlayed = [CARD]
        state.players[0]!.resources.wood = 6
        configure?.(state)
      },
    })
    session.withCtx(() => requireActiveCardRegistry('workerless space use').registerListener({
      id: 'test-2302-workerless-use', cardIds: [CARD], actionSpaces: ['day-laborer'], phases: ['after'],
      handler: () => ({ sourceCard: CARD, flow: { ...jumpLeaf({ sourceCard: CARD, targetSpaceId: target }), optional: true } }),
    }))
    sessions.push(session)
    return session
  }
  const cardPrompt = (response: SessionResponse) => response.interaction.stateId === 'wait'
    && (response.interaction.sourceCard === CARD
      || (response.interaction.request.options ?? []).some((option) => option.sourceCard === CARD))
  const accept = (session: GameSession, response: SessionResponse) => {
    const option = response.interaction.stateId === 'wait'
      ? (response.interaction.request.options ?? []).find((option) => option.value !== '__skip__')
      : undefined
    expect(option, JSON.stringify(response.interaction)).toBeDefined()
    return session.resolveChoice(0, option!.value)
  }
  const fencingTaken = (response: SessionResponse) =>
    response.state.actionSpaces.find((space) => space.id === 'fencing')!.takenBy.length

  it('uses an open round space without placing a person there', () => {
    const session = setup('fencing', (state) => revealRoundSpaces(state, 'fencing'))

    let response = session.takeAction(0, 'day-laborer')
    expect(response.ok, response.error).toBe(true)
    expect(cardPrompt(response)).toBe(true)
    response = accept(session, response)

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : undefined).toBe('farm-select')
    expect(fencingTaken(response)).toBe(0)
  })

  it('does not use a round space before it opens', () => {
    const session = setup('fencing')
    expect(session.getState().state.roundActionOrder.indexOf('fencing') + 1).toBeGreaterThan(1)

    const response = session.takeAction(0, 'day-laborer')

    expect(response.ok, response.error).toBe(true)
    expect(cardPrompt(response)).toBe(false)
    expect(response.state.events.some((event) => event.type === 'farm.fenceBuilt')).toBe(false)
    expect(response.state.players[0]!.resources.wood).toBe(6)
  })

  it('does not use an open space that another player holds exclusively', () => {
    const session = setup('fencing', (state) => {
      revealRoundSpaces(state, 'fencing')
      state.round = 1
      state.actionSpaces.find((space) => space.id === 'fencing')!.exclusiveUse = {
        playerId: state.players[1]!.id, sourceCardId: 'B023_FinalScenario', untilRound: 2,
      }
    })

    const response = session.takeAction(0, 'day-laborer')

    expect(response.ok, response.error).toBe(true)
    expect(cardPrompt(response)).toBe(false)
  })

  it('does not use a space blocked by a person on its linked space', () => {
    const blockedBy = (firstSpace: string) => {
      const session = setup('lessons-56-2f', (state) => {
        state.currentPlayerIndex = 4
        state.players[0]!.occupationHand = ['B097_Scholar']
        state.players[0]!.resources.food = 10
        state.actionSpaces.find((space) => space.id === 'copse-56')!.resources.wood = 2
      }, { playerCount: 5 })
      const first = session.takeAction(4, firstSpace)
      expect(first.ok, first.error).toBe(true)
      if (first.interaction.stateId === 'wait' && first.interaction.request.kind === 'confirm-next-player') confirmNextPlayer(session)
      expect(session.getState().state.currentPlayerIndex).toBe(0)
      return session.takeAction(0, 'day-laborer')
    }

    const blocked = blockedBy('copse-56')
    expect(blocked.ok, blocked.error).toBe(true)
    expect(blocked.state.actionSpaces.find((space) => space.id === 'lessons-56-2f')!.blockedBy?.length).toBe(1)
    expect(cardPrompt(blocked)).toBe(false)

    const open = blockedBy('forest')
    expect(open.ok, open.error).toBe(true)
    expect(cardPrompt(open)).toBe(true)
  })
})
