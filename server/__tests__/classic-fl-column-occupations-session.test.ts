import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { getActionSpaceAttachments } from '../../shared/cards/helpers/card-state'
import { getRoundSpaceActionId } from '../../shared/cards/helpers/round-action-topology'
import { setWorkersAtHome } from '../../shared/domain/player'
import { addSyntheticLinkedOccupancyRef, addWorkerRef, findActionSpaceById } from '../../shared/domain/space'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { confirmTurns } from './_helpers/classic-fl'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { createWorkSession } from './_helpers/session-fixtures'

const RECLUSE = 'CFL055_Recluse'
const PATRIOT = 'CFL056_FlemishPatriot'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(round: number, occupation?: string, configure?: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 6100,
    options: { playerCount: 4 },
    configure: state => {
      state.round = round
      state.players[0]!.occupationPlayed = occupation ? [occupation] : []
      for (const player of state.players) player.resources.food = 20
      configure?.(state)
    },
  })
  sessions.push(session)
  return session
}

function cardGains(response: SessionResponse, cardId: string) {
  return response.state.events.flatMap(event =>
    event.type === 'resource.moved' && event.sourceCardId === cardId && event.to.kind === 'player'
      ? [{ playerId: event.to.playerId, food: event.resources.food }]
      : [])
}

describe('CFL055 Recluse', () => {
  function finish(round: number, played: boolean, configure: (state: GameState) => void) {
    const session = setup(round, played ? RECLUSE : undefined, state => {
      configure(state)
      for (const player of state.players) setWorkersAtHome(state, player, 0)
    })
    const response = autoAdvanceRoundEnd(session)
    expect(response.state.round).toBe(round + 1)
    expect(response.interaction.stateId).toBe('idle')
    return response
  }

  function putPerson(state: GameState, playerIndex: number, slot: number | string, workerId = '1') {
    const spaceId = typeof slot === 'number' ? getRoundSpaceActionId(state, slot) : slot
    addWorkerRef(findActionSpaceById(state, spaceId)!, state.players[playerIndex]!.id, workerId)
  }

  it.each([
    { played: true, secondExclusive: false, opponentInColumn: false, food: 1 },
    { played: true, secondExclusive: true, opponentInColumn: false, food: 1 },
    { played: true, secondExclusive: false, opponentInColumn: true, food: 0 },
    { played: false, secondExclusive: false, opponentInColumn: false, food: 0 },
  ])('round 2 column at work end ($played, second exclusive=$secondExclusive, shared=$opponentInColumn)', scenario => {
    const response = finish(5, scenario.played, state => {
      putPerson(state, 0, 2)
      if (scenario.secondExclusive) putPerson(state, 0, 'forest', '2')
      if (scenario.opponentInColumn) putPerson(state, 1, 5)
    })
    const owner = response.state.players[0]!
    expect(owner.resources.food).toBe(20 + scenario.food)
    expect(cardGains(response, RECLUSE)).toEqual(scenario.food ? [{ playerId: owner.id, food: 1 }] : [])
  })

  it('treats rounds 12 and 13 as different columns on the revised board', () => {
    const response = finish(13, true, state => {
      putPerson(state, 0, 12)
      putPerson(state, 1, 13)
    })
    expect(cardGains(response, RECLUSE)).toEqual([{ playerId: response.state.players[0]!.id, food: 1 }])
    expect(response.state.log).toContainEqual(expect.objectContaining({
      key: 'log.cardEffectGain', params: expect.objectContaining({ cardId: RECLUSE, gain: { food: 1 } }),
    }))
  })

  it.each([true, false])('counts a Guest but ignores linked occupancy (Guest in column=%s)', guestInColumn => {
    const response = finish(5, true, state => {
      putPerson(state, 0, 'forest')
      putPerson(state, 1, 'clay-pit')
      const linkedPlayer = state.players[guestInColumn ? 1 : 0]!
      addSyntheticLinkedOccupancyRef(findActionSpaceById(state, 'lessons')!, linkedPlayer.id, '1', 'C023_JobContract')
      if (guestInColumn) {
        state.players[0]!.guests = [{ id: 'guest:1', round: state.round, sourceCardId: 'CZ314_Keg', dispatched: true }]
        putPerson(state, 0, 'day-laborer', 'guest:1')
      }
    })
    expect(cardGains(response, RECLUSE)).toEqual(guestInColumn ? [{ playerId: response.state.players[0]!.id, food: 1 }] : [])
  })
})

describe('CFL056 Flemish Patriot', () => {
  const attachments = (response: SessionResponse) =>
    Object.fromEntries(getActionSpaceAttachments(response.state.players[0]!, PATRIOT)
      .map(entry => [entry.spaceId, entry.resources.food]))

  const take = (session: GameSession, id: string) =>
    confirmTurns(session, session.takeAction(session.state.currentPlayerIndex, id))

  it('rewards the first placement, covers only revealed empty spaces and lets the owner claim one on their second placement', () => {
    const session = setup(2, PATRIOT, state => {
      addWorkerRef(findActionSpaceById(state, 'reed-bank')!, state.players[1]!.id, '1')
    })
    const first = take(session, 'forest')
    const ownerId = first.state.players[0]!.id
    const roundOne = getRoundSpaceActionId(first.state, 1)!
    expect(first.interaction.stateId).toBe('idle')
    expect(first.state.players[0]!.resources.food).toBe(21)
    expect(attachments(first)).toEqual({ [roundOne]: 1, 'clay-pit': 1, fishing: 1 })
    for (const space of ['grain-seeds', 'grove', 'copse']) take(session, space)
    const second = take(session, 'clay-pit')
    expect(second.state.players[0]!.resources.food).toBe(22)
    expect(attachments(second)).toEqual({ [roundOne]: 1, fishing: 1 })
    expect(cardGains(second, PATRIOT)).toEqual([{ playerId: ownerId, food: 1 }, { playerId: ownerId, food: 1 }])
  })

  it('carries food between rounds, stacks two even rounds and pays the next opponent the whole pile', () => {
    const session = setup(2, PATRIOT)
    for (const space of ['forest', 'grain-seeds', 'grove', 'copse', 'day-laborer', 'traveling-players', 'hollow-4', 'resource-market-4']) {
      take(session, space)
    }
    expect(session.state.round).toBe(3)
    const odd = take(session, 'grain-seeds')
    expect(cardGains(odd, PATRIOT)).toHaveLength(1)
    expect(attachments(odd)['reed-bank']).toBe(1)
    const foodBefore = odd.state.players[1]!.resources.food
    const received = take(session, 'reed-bank')
    const [owner, opponent] = received.state.players
    expect(opponent!.resources.food).toBe(foodBefore + 1)
    expect(attachments(received)).not.toHaveProperty('reed-bank')
    expect(attachments(received)['clay-pit']).toBe(1)
    for (const space of ['grove', 'copse', 'day-laborer', 'traveling-players', 'hollow-4', 'forest']) {
      take(session, space)
    }
    expect(session.state.round).toBe(4)
    const even = take(session, 'forest')
    expect(attachments(even)).toMatchObject({ 'clay-pit': 2, 'reed-bank': 1, fishing: 2 })
    const claimed = take(session, 'clay-pit')
    expect(cardGains(claimed, PATRIOT)).toEqual([
      { playerId: owner!.id, food: 1 }, { playerId: opponent!.id, food: 1 },
      { playerId: owner!.id, food: 1 }, { playerId: opponent!.id, food: 2 },
    ])
    expect(attachments(claimed)).not.toHaveProperty('clay-pit')
    expect(attachments(claimed).fishing).toBe(2)
  })

  it.each([{ round: 1, played: true }, { round: 2, played: false }])('does not distribute food in round $round with played=$played', ({ round, played }) => {
    const session = setup(round, played ? PATRIOT : undefined)
    const response = take(session, 'forest')
    expect(response.state.players[0]!.resources.food).toBe(20)
    expect(cardGains(response, PATRIOT)).toEqual([])
    expect(attachments(response)).toEqual({})
  })
})
