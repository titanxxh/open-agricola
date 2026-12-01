import { afterEach, describe, expect, it } from 'vitest'
import assert from 'node:assert/strict'
import { isSyntheticLinkedOccupancy } from '../../shared/domain/space'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { markAllWorkersUsed, setWorkersAtHome, workersAvailable } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { createWorkSession } from './_helpers/session-fixtures'
import { confirmTurns } from './_helpers/classic-fl'
import { choose } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit32Placement from './_helpers/audit/ae-negative-32-placement'

const CARD_ID = 'C023_JobContract'

describe('C023_JobContract session flow', () => {
  const setupPlay = (withOccupation: boolean) => {
    const session = new GameSession(23, undefined, { playerCount: 2 })
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.currentPlayerIndex = 0
    state.round = 14
    state.availableMajorImprovements = []
    state.players.forEach((player) => {
      setWorkersAtHome(state, player, 2)
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    })
    state.players[0]!.minorHand = [CARD_ID]
    state.players[0]!.occupationPlayed = withOccupation ? ['A116_WoodCutter'] : []
    session.loadState(state)
    return session
  }

  const playCard = (session: GameSession) => {
    let response: SessionResponse = session.takeAction(0, 'major-improvement')
    for (let step = 0; step < 3 && response.state.players[0]!.minorHand.includes(CARD_ID); step++) {
      if (response.interaction.stateId !== 'wait') break
      const option = response.interaction.request.options?.find((candidate) =>
        candidate.value === CARD_ID || candidate.value.startsWith('action-improvement-'),
      )
      if (!option) break
      response = session.resolveChoice(0, option.value)
    }
    return response
  }

  const setupSession = () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 5
    state.roundPhase = 'work'
    state.players.forEach((player) => {
      player.minorHand = ['__test_placeholder__']
      player.occupationHand = ['__test_placeholder__']
    })
    state.players[0]!.minorPlayed.push(CARD_ID)
    state.players[0]!.occupationHand = ['A113_HeresyTeacher']
    state.players[0]!.resources.food = 5
    session.loadState(state)
    return session
  }

  it('C023 S1: with no occupations Job Contract can be played at no cost', () => {
    const response = playCard(setupPlay(false))

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  })

  it('C023 S2: accepting after Day Laborer plays an occupation and occupies Lessons with a linked person', () => {
    const session = setupSession()
    let resp = session.takeAction(0, 'day-laborer')

    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.state.actionSpaces.find((space) => space.id === 'lessons')?.takenBy).toEqual([])
    if (resp.interaction.stateId !== 'wait' || resp.interaction.request.kind !== 'choice') return
    const accept = resp.interaction.request.options.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()

    resp = session.resolveChoice(0, accept!.value)
    const lessons = resp.state.actionSpaces.find((space) => space.id === 'lessons')!
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.occupationPlayed).toContain('A113_HeresyTeacher')
    expect(isSyntheticLinkedOccupancy(lessons.takenBy[0], {
      sourceCard: CARD_ID,
      linkedWorkerId: '1',
    })).toBe(true)
    expect(resp.state.log.length).toBeGreaterThan(0)
    expect(resp.scores).toHaveLength(2)
  })

  it('uses Lessons with the original person, resolves Tasting, and pays the native occupation cost once', () => {
    const session = createWorkSession({ seed: 23, configure(state) {
      const owner = state.players[0]!
      owner.minorPlayed = [CARD_ID, 'B063_Tasting']
      owner.occupationPlayed = ['A116_WoodCutter']
      owner.occupationHand = ['A110_Roughcaster']
      owner.resources.grain = 1
      owner.resources.food = 0
    } })
    try {
      let response = session.takeAction(0, 'day-laborer')
      const option = response.interaction.stateId === 'wait'
        && response.interaction.request.options?.find(entry => entry.value !== '__skip__')
      expect(option).toBeTruthy()
      if (!option) throw new Error('Job Contract offer missing')
      response = choose(session, response, option.value)
      for (let step = 0; step < 5 && response.interaction.stateId === 'wait' &&
        (response.interaction.request.kind === 'choice' || response.interaction.request.kind === 'select-trigger'); step++) {
        const next = response.interaction.request.options.find(entry => !entry.disabled && !entry.value.startsWith('__'))
        if (!next) throw new Error('No executable option')
        response = choose(session, response, next.value)
      }
      response = confirmTurns(session, response)
      expect(response.interaction.stateId, JSON.stringify(response.interaction)).toBe('idle')
      expect(response.state.players[0]!.occupationPlayed).toContain('A110_Roughcaster')
      expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, food: 5 })
      expect(workersAvailable(response.state, response.state.players[0]!)).toBe(1)
      expect(response.state.events.filter(event => event.type === 'actionSpace.useStarted')).toMatchObject([
        { spaceId: 'day-laborer', newPlacement: true, personUse: { workerId: '1', placementOrdinal: 1 } },
        { spaceId: 'lessons', newPlacement: false, personUse: { workerId: '1', placementOrdinal: 1 } },
      ])
      expect(response.state.log.filter(entry => entry.key === 'log.placeFarmer')).toHaveLength(1)
      expect(response.scores).toHaveLength(2)
    } finally { session.dispose() }
  })

  it('honors the Lessons veto from Farm School Graduate', () => {
    const session = createWorkSession({ seed: 23, configure(state) {
      state.players[0]!.minorPlayed = [CARD_ID]
      state.players[0]!.occupationPlayed = ['CWM020_FarmSchoolGraduate']
      state.players[0]!.occupationHand = ['A110_Roughcaster']
    } })
    try {
      const result = confirmTurns(session, session.takeAction(0, 'day-laborer'))
      expect(result.interaction.stateId).toBe('idle')
      expect(result.state.players[0]!.occupationHand).toEqual(['A110_Roughcaster'])
      expect(result.state.actionSpaces.find(space => space.id === 'lessons')!.takenBy).toEqual([])
    } finally { session.dispose() }
  })

  it('C023 S3: declining after Day Laborer leaves Lessons unoccupied and the occupation in hand', () => {
    const session = setupSession()
    let resp = session.takeAction(0, 'day-laborer')
    expect(resp.interaction.stateId).toBe('wait')

    resp = session.resolveChoice(0, '__skip__')
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.occupationPlayed).not.toContain('A113_HeresyTeacher')
    expect(resp.state.actionSpaces.find((space) => space.id === 'lessons')?.takenBy).toEqual([])
    expect(resp.state.log.length).toBeGreaterThan(0)
    expect(resp.scores).toHaveLength(2)
  })

  it('C023 S4: an occupied Lessons space prevents the Job Contract offer', () => {
    const session = setupSession()
    const state = session.getState().state
    const lessons = state.actionSpaces.find((space) => space.id === 'lessons')!
    lessons.takenBy = [{
      playerId: state.players[1]!.id,
      workerId: state.players[1]!.workers[0]!.id,
    }]
    session.loadState(state)

    const response = session.takeAction(0, 'day-laborer')

    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : response.interaction.stateId)
      .toBe('confirm-next-player')
    expect(response.state.players[0]!.occupationPlayed).not.toContain('A113_HeresyTeacher')
    expect(response.state.actionSpaces.find((space) => space.id === 'lessons')!.takenBy).toHaveLength(1)
  })

  it('C023 S5: the linked Lessons occupancy is removed at round end', () => {
    const session = setupSession()
    let response = session.takeAction(0, 'day-laborer')
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return
    const accept = response.interaction.request.options.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    response = session.resolveChoice(0, accept!.value)
    response.state.players.forEach((player) => markAllWorkersUsed(response.state, player))
    session.loadState(response.state)

    response = session.performRoundEnd()

    expect(response.ok, response.error).toBe(true)
    expect(response.state.actionSpaces.find((space) => space.id === 'lessons')!.takenBy).toEqual([])
  })

  it('C023 S6: a played occupation keeps Job Contract unavailable', () => {
    const response = playCard(setupPlay(true))

    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.minorPlayed).not.toContain(CARD_ID)
  })
})

describe('ae-negative-32-placement', () => {
  const { sessions, save, ok, choose, pendingCard, trigger, finish, ready, action, progress, buy, accept, job } = audit32Placement
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('C023 N1 actual zero occupation purchase and Day Laborer then Lessons use one person and block both spaces until the natural next round', () => { const s = job(false), bought = finish(s, buy(s, 'C023_JobContract')); assert.ok(bought.state.players[0]!.minorPlayed.includes('C023_JobContract')); const t = job(), p = accept(t, ok(t.takeAction(0, 'day-laborer')), 'C023_JobContract'); let r = p; if (!r.state.players[0]!.occupationPlayed.includes('A110_Roughcaster'))
      r = ok(t.resolveChoice(0, 'A110_Roughcaster')); r = finish(t, r); assert.equal(r.state.players[0]!.resources.food, 102); assert.equal(r.state.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy.length, 1); assert.equal(r.state.actionSpaces.find(a => a.id === 'lessons')!.takenBy.length, 1); assert.equal(workersAvailable(r.state, r.state.players[0]!), 1); const next = progress(t, 6); assert.equal(next.state.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy.length, 0); assert.equal(next.state.actionSpaces.find(a => a.id === 'lessons')!.takenBy.length, 0); save('C023-N1', { bought, p, r, next }); });
  it('C023 N2 decline leaves Lessons unoccupied and an actual opponent occupying Lessons prevents a second Lessons use', () => { const s = job(), p = trigger(s, ok(s.takeAction(0, 'day-laborer')), 'C023_JobContract'), decline = finish(s, choose(s, p, o => o.value === '__skip__')); assert.ok(decline.state.players[0]!.occupationHand.includes('A110_Roughcaster')); assert.equal(decline.state.actionSpaces.find(a => a.id === 'lessons')!.takenBy.length, 0); const t = job(), first = action(t, 0, 'forest'); ready(t); let opponent = ok(t.takeAction(1, 'lessons')); if (!opponent.state.players[1]!.occupationPlayed.includes('A116_WoodCutter'))
      opponent = ok(t.resolveChoice(1, 'A116_WoodCutter')); finish(t, opponent); const r = action(t, 0, 'day-laborer'); assert.equal(pendingCard(r, 'C023_JobContract'), false); assert.equal(r.state.players[0]!.occupationPlayed.length, 0); save('C023-N2', { p, decline, first, opponent, r }); });
  it('C023 N3 an occupation blocks purchase and a held card cannot teach an occupation from Day Laborer', () => { const s = job(false, 1), poor = buy(s, 'C023_JobContract'); assert.ok(poor.state.players[0]!.minorHand.includes('C023_JobContract')); assertRejectedUnchanged(s, () => s.resolveChoice(0, 'C023_JobContract')); const t = job(false), hand = action(t, 0, 'day-laborer'); assert.ok(hand.state.players[0]!.occupationHand.includes('A110_Roughcaster')); assert.equal(hand.state.actionSpaces.find(a => a.id === 'lessons')!.takenBy.length, 0); assert.equal(hand.state.players[0]!.resources.food, 102); save('C023-N3', { poor, hand }); });
})
