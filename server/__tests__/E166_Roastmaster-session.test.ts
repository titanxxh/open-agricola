import assert from 'node:assert/strict'
import { afterEach, expect, it, describe } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { assertEmptyAccumulationRejected } from './_helpers/negative-rule-audit'
import * as audit58Livestock from './_helpers/audit/ae-negative-58-livestock'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, offers, ok, pick, settle, skip, stock, use } from './_helpers/single-card-session'

describe('ae-negative-58-livestock', () => {
  const { sessions, ok, save, make, finish, count } = audit58Livestock
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('E166 N1 Fishing and Traveling Players each move exactly one food to the other original space before collection and gain one cattle', () => {
    for (const space of ['fishing', 'traveling-players']) {
      const other = space === 'fishing' ? 'traveling-players' : 'fishing'
      const session = make('E166_Roastmaster', state => { state.players[0]!.resources.food = 0; state.actionSpaces.find(candidate => candidate.id === space)!.resources.food = 3; state.actionSpaces.find(candidate => candidate.id === other)!.resources.food = 2 })
      const response = finish(session, ok(session.takeAction(0, space)), true)
      assert.equal(response.state.players[0]!.resources.food, 2)
      assert.deepEqual(count(response), [0, 0, 1])
      assert.equal(response.state.actionSpaces.find(candidate => candidate.id === space)!.resources.food, 0)
      assert.equal(response.state.actionSpaces.find(candidate => candidate.id === other)!.resources.food, 3)
      save(`E166-N1-${space}`, response)
    }
  })
  it('E166 N2 optional decline and card only in hand preserve the full Fishing pile and grant no cattle', () => {
    for (const played of [true, false]) {
      const session = make('E166_Roastmaster', state => { state.players[0]!.resources.food = 0; state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 3; state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food = 2 }, played)
      if (!played) assert.ok(session.getState().state.players[0]!.occupationHand.includes('E166_Roastmaster'))
      const response = finish(session, ok(session.takeAction(0, 'fishing')), !played)
      assert.equal(response.state.players[0]!.resources.food, 3)
      assert.deepEqual(count(response), [0, 0, 0])
      assert.equal(response.state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food, 2)
      save(`E166-N2-${played}`, response)
    }
  })
  it('E166 N3 empty source cannot move food or gain cattle and unrelated owner or opponent action cannot trigger', () => {
    const empty = make('E166_Roastmaster', state => { state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 0 })
    const emptyResponse = assertEmptyAccumulationRejected(empty, 0, 'fishing')
    assert.deepEqual(count(emptyResponse), [0, 0, 0])
    for (const actor of [0, 1]) {
      const session = make('E166_Roastmaster', state => { state.currentPlayerIndex = actor })
      const response = finish(session, ok(session.takeAction(actor, actor === 0 ? 'grain-seeds' : 'fishing')), true)
      assert.deepEqual(count(response), [0, 0, 0])
      save(`E166-N3-${actor}`, response)
    }
    save('E166-N3-empty', emptyResponse)
  })
  it('E166 N4 whole Fishing undo restores both food piles cattle and worker before one accepted replay', () => {
    const session = make('E166_Roastmaster', state => { state.players[0]!.resources.food = 0; state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 2; state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food = 1 })
    const response = finish(session, ok(session.takeAction(0, 'fishing')), true)
    const undone = ok(session.undoAction())
    assert.equal(undone.state.players[0]!.resources.food, 0)
    assert.deepEqual(count(undone), [0, 0, 0])
    assert.equal(undone.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food, 2)
    assert.equal(undone.state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food, 1)
    assert.equal(undone.state.actionSpaces.find(space => space.id === 'fishing')!.takenBy.length, 0)
    const replay = finish(session, ok(session.takeAction(0, 'fishing')), true)
    assert.equal(replay.state.players[0]!.resources.food, 1)
    assert.deepEqual(count(replay), [0, 0, 1])
    save('E166-N4', { response, undone, replay })
  })
})

describe('E166 Roastmaster with 1 food on the used space', () => {
  afterEach(disposeCardSessions)

  const setup = (spaceId: string, configure?: (state: GameState) => void) =>
    cardSession({ players: spaceId === 'traveling-players-56' ? 5 : 4 }, (player, state) => {
      player.occupationPlayed = ['E166_Roastmaster']
      stock(state, spaceId, { food: 1 })
      configure?.(state)
    })
  const spaceOf = (response: SessionResponse, id: string) => response.state.actionSpaces.find(space => space.id === id)!
  const pending = (response: SessionResponse) =>
    response.interaction.stateId === 'wait' ? response.interaction.request.kind : response.interaction.stateId

  it.each([
    ['fishing', 'traveling-players'],
    ['traveling-players', 'fishing'],
    ['traveling-players-56', 'fishing'],
  ])('moves the last food from %s to %s and finishes the use without food', (used, other) => {
    const session = setup(used, state => stock(state, other, { food: 2 }))
    const response = pick(session, use(session, used), { gained: { cattle: 1 } })
    expect(pending(response)).toBe('confirm-next-player')
    expect(goodsOf(response)).toMatchObject({ cattle: 1, food: 0 })
    expect(spaceOf(response, used).resources.food).toBe(0)
    expect(spaceOf(response, used).takenBy).toHaveLength(1)
    expect(spaceOf(response, other).resources.food).toBe(3)
  })

  it('takes the food when the move is declined', () => {
    const session = setup('fishing')
    const response = skip(session, use(session, 'fishing'))
    expect(pending(response)).toBe('confirm-next-player')
    expect(goodsOf(response)).toMatchObject({ cattle: 0, food: 1 })
  })

  it('still triggers the reactions after the use', () => {
    const session = setup('fishing', state => { state.players[1]!.occupationPlayed = ['D134_OysterEater'] })
    const response = pick(session, use(session, 'fishing'), { gained: { cattle: 1 } })
    expect(pending(response)).toBe('confirm-next-player')
    expect(response.state.players[1]!.cardStates.D134_OysterEater?.counters?.bonusVp).toBe(1)
  })

  it('leaves 0 food for E055 Stone Weir to count when the owner orders the move first', () => {
    const session = setup('fishing', state => {
      state.players[0]!.minorPlayed = ['E055_StoneWeir']
      state.players[0]!.preferences = { autoResolveIndependentReactions: false }
    })
    expect(pending(use(session, 'fishing'))).toBe('select-trigger')
    const response = pick(session, ok(session.resolveChoice(0, 'E166_Roastmaster')), { gained: { cattle: 1 } })
    expect(pending(response)).toBe('confirm-next-player')
    expect(goodsOf(response)).toMatchObject({ cattle: 1, food: 4 })
  })

  it('keeps the emptied space closed to the next person', () => {
    const session = setup('traveling-players', state => { state.players[0]!.occupationPlayed.push('D151_SpinDoctor') })
    const granted = pick(session, use(session, 'traveling-players'), { gained: { cattle: 1 } })
    if (granted.interaction.stateId !== 'wait') throw new Error('expected the Spin Doctor offer')
    expect(granted.interaction.sourceCard).toBe('D151_SpinDoctor')
    const accept = granted.interaction.request.options!.find(option => option.value !== '__skip__')!
    const targets = offers(settle(session, ok(session.resolveChoice(0, accept.value)))).map(offer => offer.value)
    expect(targets).toContain('fishing')
    expect(targets.filter(value => value.endsWith('traveling-players'))).toEqual([])
  })

  it('finishes the use after the new cattle needs a reorganization', () => {
    const session = setup('fishing', state => {
      const player = state.players[0]!
      player.pastures = []
      player.resources.sheep = 1
      player.houseAnimals = { sheep: 1 }
    })
    const offered = ok(session.takeAction(0, 'fishing'))
    if (offered.interaction.stateId !== 'wait') throw new Error('expected the Roastmaster offer')
    const accept = offered.interaction.request.options!.find(option => option.value !== '__skip__')!
    const reorganizing = ok(session.resolveChoice(0, accept.value))
    expect(pending(reorganizing)).toBe('animal-reorg')
    const response = settle(session, reorganizing)
    expect(pending(response)).toBe('confirm-next-player')
    expect(goodsOf(response).food).toBe(0)
    expect(spaceOf(response, 'fishing').takenBy).toHaveLength(1)
  })

  it('finishes the use from a save made at the offer', () => {
    const session = setup('fishing')
    ok(session.takeAction(0, 'fishing'))
    const restored = restoreSession(session)
    const response = pick(restored, restored.getState(), { gained: { cattle: 1 } })
    expect(pending(response)).toBe('confirm-next-player')
    expect(goodsOf(response)).toMatchObject({ cattle: 1, food: 0 })
    restored.dispose()
  })

  it('gives the food back to the space when the use is undone', () => {
    const session = setup('fishing')
    pick(session, use(session, 'fishing'), { gained: { cattle: 1 } })
    const response = ok(session.undoAction())
    expect(goodsOf(response)).toMatchObject({ cattle: 0, food: 0 })
    expect(spaceOf(response, 'fishing').resources.food).toBe(1)
    expect(spaceOf(response, 'fishing').takenBy).toHaveLength(0)
  })
})
