import { afterEach, describe, expect, it } from 'vitest'
import { getWorkerHeldOnCard } from '../../shared/cards/helpers/card-held-workers'
import { createLinkedSpaceUseLeaf } from '../../shared/cards/helpers/linked-space-use'
import { findActionSpaceById } from '../../shared/domain/space'
import type { GameState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { choose, playImprovement } from './_helpers/card-play-lifecycle'
import { confirmTurns } from './_helpers/classic-fl'
import { createWorkSession } from './_helpers/session-fixtures'

const JOB = 'C023_JobContract'
const CHAIR = 'C022_BasketChair'
const HUSBAND = 'D094_HenpeckedHusband'
const SWAGMAN = 'A129_Swagman'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const space = (state: GameState, id: string) => findActionSpaceById(state, id)!
const accept = (session: GameSession, response: SessionResponse) => {
  const option = response.interaction.stateId === 'wait' && response.interaction.request.options?.find(
    entry => !entry.disabled && !entry.value.startsWith('__'))
  if (!option) throw new Error(JSON.stringify(response.interaction))
  return choose(session, response, option.value)
}

function firstPersonUsesLessons(card: string) {
  const session = createWorkSession({ seed: 23, configure(state) {
    const owner = state.players[0]!
    owner.minorPlayed = [JOB]
    owner.occupationPlayed = card === HUSBAND ? [HUSBAND] : []
    owner.occupationHand = ['A110_Roughcaster']
    owner.minorHand = [CHAIR]
    owner.resources.wood = 5
    owner.resources.reed = 2
    space(state, 'lessons').linkedGroupId = 'paired-lessons'
    space(state, 'fishing').linkedGroupId = 'paired-lessons'
  } })
  sessions.push(session)
  const used = confirmTurns(session, accept(session, session.takeAction(0, 'day-laborer')))
  expect(used.state.players[0]!.occupationPlayed).toContain('A110_Roughcaster')
  expect(space(used.state, 'lessons').takenBy[0]?.synthetic?.linkedWorkerId).toBe('1')
  expect(space(used.state, 'fishing').blockedBy).toMatchObject([{ playerId: 'p1', workerId: '1' }])
  confirmTurns(session, session.takeAction(1, 'grain-seeds'))
  return session
}

const expectReleased = (state: GameState, first = 'day-laborer', second = 'lessons') => {
  expect(space(state, first).takenBy).toEqual([])
  expect(space(state, second).takenBy).toEqual([])
  expect(space(state, 'fishing').blockedBy).toEqual([])
}

describe('releasing the person using two spaces', () => {
  it('clears both spaces and the linked block when Basket Chair holds the first person', () => {
    const session = firstPersonUsesLessons(CHAIR)
    const pending = playImprovement(session, CHAIR, 'meeting-place')
    const recalled = accept(session, pending)
    expect(getWorkerHeldOnCard(recalled.state.players[0]!, CHAIR)).toBe('1')
    expectReleased(recalled.state)
  })

  it('clears both spaces and the linked block when Henpecked Husband recalls the first person', () => {
    const session = firstPersonUsesLessons(HUSBAND)
    let result = session.takeAction(0, 'farm-expansion')
    if (result.interaction.stateId === 'wait' && result.interaction.request.kind === 'choice') {
      const construct = result.interaction.request.options.find(option => option.labelKey === 'actions.construct.name')!
      result = choose(session, result, construct.value)
    }
    if (result.interaction.stateId !== 'wait' || result.interaction.request.kind !== 'farm-select'
      || result.interaction.request.farm.farmType !== 'room') throw new Error(JSON.stringify(result.interaction))
    const room = result.interaction.request.farm.selectableTiles[0]!
    result = session.commitSelectionChoice(0, { rooms: [room] })
    expect(result.ok, result.error).toBe(true)
    expectReleased(result.state)
    expect(result.state.players[0]!.rooms).toBe(3)
    expect(space(result.state, 'farm-expansion').takenBy[0]?.workerId).toBe('2')
  })

  it('moves the same person to Swagman’s destination and releases both original spaces', () => {
    const source = 'test-linked-day-laborer'
    const session = createWorkSession({ seed: 129, configure(state) {
      const owner = state.players[0]!
      owner.occupationPlayed = [SWAGMAN]
      owner.minorPlayed = [source]
      owner.resources.wood = 2
      space(state, 'day-laborer').linkedGroupId = 'paired-laborer'
      space(state, 'fishing').linkedGroupId = 'paired-laborer'
    }, cardImpls: { [source]: { listeners: [{
      id: source, cardIds: [source], actionSpaces: ['grain-seeds'], phases: ['immediatelyAfter'],
      handler: ({ actionSpaceUse }) => actionSpaceUse?.personUse ? { flow: createLinkedSpaceUseLeaf({
        sourceCard: source, personUse: actionSpaceUse.personUse, targetSpaceId: 'day-laborer',
      }) } : undefined,
    }] } } })
    sessions.push(session)
    const ordered = session.takeAction(0, 'grain-seeds')
    expect(ordered.interaction.stateId === 'wait' && ordered.interaction.request.kind).toBe('select-trigger')
    const linked = choose(session, ordered, source)
    expect(linked.interaction.stateId === 'wait' && linked.interaction.request.kind).toBe('select-trigger')
    const pending = choose(session, linked, SWAGMAN)
    expect(pending.interaction.stateId === 'wait' && pending.interaction.sourceCard).toBe(SWAGMAN)
    expect(space(pending.state, 'day-laborer').takenBy[0]?.synthetic?.linkedWorkerId).toBe('1')
    expect(space(pending.state, 'fishing').blockedBy).toMatchObject([{ playerId: 'p1', workerId: '1' }])
    const moved = accept(session, pending)
    expectReleased(moved.state, 'grain-seeds', 'day-laborer')
    expect(space(moved.state, 'farm-expansion').takenBy).toEqual([{ playerId: 'p1', workerId: '1' }])
  })
})
