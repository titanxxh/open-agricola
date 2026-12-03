import { describe, expect, it, afterEach } from 'vitest'
import { GameSession, type SessionResponse } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { getCardEffect } from '../../shared/cards/card-effects'
import {
  recordRoundPlacement,
  getRoundPlacementDetails,
} from '../../shared/cards/helpers/round-placement'
import {
  getWorkerHeldOnCard,
} from '../../shared/cards/helpers/card-held-workers'
import {
  setActiveWorkerCount,
  setWorkersAtHome,
  workersAvailable,
  familySize,
} from '../../shared/domain/player'
import { addSyntheticLinkedOccupancyRef, addWorkerRef, isSyntheticLinkedOccupancy } from '../../shared/domain/space'

import '../../shared/cards/C/C022_BasketChair'
import '../../shared/cards/C/C023_JobContract'
// Import a second, cheap minor so the minor-selection choice never has exactly
// one option (which would otherwise auto-resolve past the choice state the
// tests need to observe).
import '../../shared/cards/C/C057_Crudite'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit32Placement from './_helpers/audit/ae-negative-32-placement'

const CARD_ID = 'C022_BasketChair'
const FILLER_MINOR = 'C057_Crudite' // free-cost, no prerequisites

const movementLogs = (response: SessionResponse) => response.state.log.filter(
  entry => entry.key === 'log.actionDetail' && entry.params?.cardId === CARD_ID,
)

/**
 * Simulate that `workerId` of player `p` has already been placed on
 * `spaceId` earlier in the work phase: add the worker ref to the space and
 * record a matching round-placement entry. Does NOT run the space's action
 * flow — mirrors A025_Bassinet-session.test.ts / D024_BrotherlyLove-session.test.ts.
 */
const simulatePlacement = (
  session: GameSession,
  playerIndex: number,
  spaceId: string,
  workerId: string,
) => {
  const state = session.getState().state
  const p = state.players[playerIndex]!
  const space = state.actionSpaces.find((s) => s.id === spaceId)
  if (!space) throw new Error(`space not found: ${spaceId}`)
  addWorkerRef(space, p.id, workerId)
  recordRoundPlacement(p, spaceId, workerId)
  session.loadState(state)
}

/**
 * Base 2-player setup at round 3 (non-harvest). P1 has C22 + a filler minor
 * in hand and 1 reed (exact C22 buy cost). `activeWorkers` controls P1's
 * active worker count (default 3 — enough for a prefab placement on forest +
 * a placement on meeting-place + one at-home worker for the onBuy-triggered
 * place-farmer step).
 */
const setup = (options?: { activeWorkers?: number; reed?: number }) => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 3

  const p1 = state.players[0]!
  const active = options?.activeWorkers ?? 3
  setActiveWorkerCount(p1, active)
  setWorkersAtHome(state, p1, active)
  p1.minorHand = [CARD_ID, FILLER_MINOR]
  p1.resources = { ...p1.resources, reed: options?.reed ?? 1 }

  session.loadState(state)
  return session
}

/**
 * Drive meeting-place → accept optional minor-improvement → pick C22. Returns
 * the response after C22 is paid for (i.e. right after onBuy has fired).
 */
const buyC22ViaMeetingPlace = (session: GameSession) => {
  let resp = session.takeAction(0, 'meeting-place')
  if (resp.interaction.stateId !== 'wait') {
    throw new Error(`expected optional minor-improvement choice, got ${resp.interaction.stateId}`)
  }
  const acceptMinor = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
  if (!acceptMinor) throw new Error('accept-minor-improvement option missing')
  resp = session.resolveChoice(0, acceptMinor.value)
  if (resp.interaction.stateId !== 'wait') {
    throw new Error(`expected minor-selection choice, got ${resp.interaction.stateId}`)
  }
  const c22Option = resp.interaction.request.options?.find((o) => o.value === CARD_ID)
  if (!c22Option) throw new Error('C22 option missing from minor selection')
  return session.resolveChoice(0, c22Option.value)
}

const acceptExtraPlacement = (session: GameSession, response: SessionResponse) => {
  expect(response.interaction.stateId).toBe('wait')
  const accept = response.interaction.request.options?.find((option) => option.value !== '__skip__')
  expect(accept).toBeDefined()
  return session.resolveChoice(0, accept!.value)
}

describe('C022_BasketChair session', () => {
  it('C022 S1: paying one reed can recall the first placed person and immediately place another', () => {
    const session = setup({ activeWorkers: 3 })
    simulatePlacement(session, 0, 'forest', '1')

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(resp.state.players[0]!.resources.reed).toBe(0)

    // onBuy should present an optional accept/skip for the recall+place seq.
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOption).toBeDefined()
    expect(resp.interaction.request.options?.some((o) => o.value === '__skip__')).toBe(true)

    // Accept → recall worker 1 onto C22 and open place-farmer choice.
    resp = session.resolveChoice(0, acceptOption!.value)
    expect(resp.ok).toBe(true)

    // Forest is freed of P1; worker 1 is held on C22; one at-home worker (3) left.
    const forestAfterRecall = resp.state.actionSpaces.find((s) => s.id === 'forest')!
    expect(forestAfterRecall.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBe('1')
    expect(workersAvailable(resp.state, resp.state.players[0]!)).toBe(1)

    resp = acceptExtraPlacement(session, resp)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const clayPitOption = resp.interaction.request.options?.find((o) => o.value === 'clay-pit')
    expect(clayPitOption).toBeDefined()
    // The freed Forest must also be available as a placement option.
    expect(resp.interaction.request.options?.some((o) => o.value === 'forest')).toBe(true)

    resp = session.resolveChoice(0, clayPitOption!.value)
    expect(resp.ok).toBe(true)

    const clayPit = resp.state.actionSpaces.find((s) => s.id === 'clay-pit')!
    // Smallest at-home worker (id '3') takes clay-pit.
    expect(clayPit.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '3')).toBe(true)
    expect(workersAvailable(resp.state, resp.state.players[0]!)).toBe(0)
    // heldWorkerId persists until return-home.
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBe('1')
  })

  it('C022 S2: lacking reed keeps Basket Chair unavailable and leaves the first placement untouched', () => {
    const session = setup({ activeWorkers: 3, reed: 0 })
    simulatePlacement(session, 0, 'forest', '1')

    let resp = session.takeAction(0, 'meeting-place')
    expect(resp.ok, resp.error).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptMinor = resp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(acceptMinor).toBeDefined()
    resp = session.resolveChoice(0, acceptMinor!.value)

    expect(resp.interaction.stateId).toBe('wait')
    expect(resp.interaction.stateId === 'wait'
      ? (resp.interaction.request.options ?? []).some((option) => option.value === CARD_ID)
      : false).toBe(false)
    expect(resp.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(resp.state.players[0]!.resources.reed).toBe(0)
    expect(resp.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy)
      .toContainEqual(expect.objectContaining({ playerId: 'p1', workerId: '1' }))
  })

  it('C022 S3: declining the optional recall leaves the first placement untouched', () => {
    const session = setup({ activeWorkers: 3 })
    simulatePlacement(session, 0, 'forest', '1')

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    resp = session.resolveChoice(0, '__skip__')
    expect(resp.ok).toBe(true)

    // Forest still holds worker 1; no heldWorkerId; worker 3 still at home.
    const forest = resp.state.actionSpaces.find((s) => s.id === 'forest')!
    expect(forest.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '1')).toBe(true)
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBeUndefined()
    expect(movementLogs(resp)).toEqual([])
    // Two workers placed (forest prefab + meeting-place), one at home.
    expect(workersAvailable(resp.state, resp.state.players[0]!)).toBe(1)
  })

  it('case 3 — no prior placement: onBuy emits no flow (direct effect check)', () => {
    // Case 3 is expressed at the effect level: with an empty placement history
    // onBuy must return undefined. Through takeAction → meeting-place the
    // meeting-place placement itself becomes the first recorded placement, so
    // this invariant is only cleanly observable on the effect itself.
    const session = setup({ activeWorkers: 2 })
    const state = session.getState().state
    const player = state.players[0]!
    expect(getRoundPlacementDetails(player)).toHaveLength(0)

    const effect = session.withCtx(() => getCardEffect(CARD_ID))
    expect(effect).toBeDefined()
    expect(effect!.onBuy).toBeDefined()
    const flow = session.withCtx(() => effect!.onBuy!(state, player))
    expect(flow).toBeUndefined()
  })

  it('case 4 — first placement on Meeting Place: no flow offered (direct effect check)', () => {
    const session = setup({ activeWorkers: 3 })
    simulatePlacement(session, 0, 'meeting-place', '1')

    const state = session.getState().state
    const player = state.players[0]!
    const effect = session.withCtx(() => getCardEffect(CARD_ID))
    const flow = session.withCtx(() => effect!.onBuy!(state, player))
    expect(flow).toBeUndefined()
  })

  it('C022 S4: a first placement on Meeting Place cannot be recalled by Basket Chair', () => {
    const session = setup({ activeWorkers: 2 })

    const resp = buyC22ViaMeetingPlace(session)

    expect(resp.ok, resp.error).toBe(true)
    expect(resp.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(resp.state.actionSpaces.find((space) => space.id === 'meeting-place')!.takenBy)
      .toContainEqual(expect.objectContaining({ playerId: 'p1', workerId: '1' }))
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBeUndefined()
    const c22Choice = resp.interaction.stateId === 'wait'
      && (resp.interaction.request.options ?? []).some((option) => option.sourceCard === CARD_ID)
    expect(c22Choice).toBe(false)
  })

  it('can hold the recalled worker and decline placing another person', () => {
    const session = setup({ activeWorkers: 3 })
    simulatePlacement(session, 0, 'forest', '1')
    const offered = buyC22ViaMeetingPlace(session)
    const accept = offered.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    const recalled = session.resolveChoice(0, accept!.value)
    expect(getWorkerHeldOnCard(recalled.state.players[0]!, CARD_ID)).toBe('1')
    const response = session.resolveChoice(0, '__skip__')
    expect(response.ok, response.error).toBe(true)
    const player = response.state.players[0]!
    expect(getWorkerHeldOnCard(player, CARD_ID)).toBe('1')
    expect(workersAvailable(response.state, player)).toBe(1)
    expect(movementLogs(response)).toMatchObject([
      { playerId: player.id, params: { player: player.name, cardId: CARD_ID, fromSpace: 'actions.forest.name' } },
    ])
    expect(response.state.log.filter(entry => entry.key === 'log.placeFarmer')).toMatchObject([
      { playerId: player.id, params: { action: 'actions.meeting-place.name' } },
    ])
    expect(response.state.events.filter(event => event.type === 'action.detailLogged' && event.trigger?.workerMoveToCard))
      .toMatchObject([{ trigger: { workerMoveToCard: { workerId: '1', fromSpaceId: 'forest', cardId: CARD_ID } } }])
    expect(getRoundPlacementDetails(player).map(placement => placement.spaceId)).toEqual(['forest', 'meeting-place'])
    expect(response.state.events.filter(event => event.type === 'actionSpace.useStarted'))
      .toMatchObject([{ spaceId: 'meeting-place' }])
  })

  it('C022 S5: without another person Basket Chair still recalls the first worker', () => {
    const session = setup({ activeWorkers: 2 })
    simulatePlacement(session, 0, 'forest', '1')
    const offered = buyC22ViaMeetingPlace(session)
    expect(offered.interaction.stateId).toBe('wait')
    if (offered.interaction.stateId !== 'wait') return
    const accept = offered.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()

    const response = session.resolveChoice(0, accept!.value)

    expect(response.ok, response.error).toBe(true)
    expect(getWorkerHeldOnCard(response.state.players[0]!, CARD_ID)).toBe('1')
    expect(response.state.actionSpaces.find((space) => space.id === 'forest')!.takenBy).toEqual([])
    expect(response.interaction.stateId === 'wait' ? response.interaction.request.kind : null)
      .not.toBe('engine-blocked')
    const undone = session.undoStep(0)
    expect(undone.ok, undone.error).toBe(true)
    expect(getWorkerHeldOnCard(undone.state.players[0]!, CARD_ID)).toBeUndefined()
    expect(movementLogs(undone)).toEqual([])
  })

  it('C022 S6: recalling from Wish for Children moves only the adult and leaves the newborn', () => {
    const session = setup({ activeWorkers: 4 })
    simulatePlacement(session, 0, 'wish-children', '1')
    const withAdult = session.getState().state
    const player = withAdult.players[0]!
    const newborn = player.workers.find((worker) => worker.id === '3')!
    newborn.isNewborn = true
    addWorkerRef(withAdult.actionSpaces.find((space) => space.id === 'wish-children')!, player.id, newborn.id)
    session.loadState(withAdult)

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const accept = resp.interaction.request.options?.find((option) => option.value !== '__skip__')
    expect(accept).toBeDefined()
    resp = session.resolveChoice(0, accept!.value)

    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBe('1')
    expect(resp.state.actionSpaces.find((space) => space.id === 'wish-children')!.takenBy)
      .toContainEqual(expect.objectContaining({ playerId: 'p1', workerId: '3' }))
    expect(resp.interaction.stateId).toBe('wait')
    resp = acceptExtraPlacement(session, resp)
    expect(resp.interaction.stateId === 'wait'
      ? resp.interaction.request.options?.some((option) => option.value === 'clay-pit')
      : false).toBe(true)
  })

  it('case 6 — re-placing on freed origin: Forest can be reused by the extra place-farmer', () => {
    const session = setup({ activeWorkers: 3 })
    // Seed forest wood so re-occupying it collects a positive gain.
    const state0 = session.getState().state
    state0.actionSpaces.find((s) => s.id === 'forest')!.resources.wood = 3
    session.loadState(state0)

    simulatePlacement(session, 0, 'forest', '1')

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = (resp.interaction.request.options ?? []).find((o) => o.value !== '__skip__')!

    resp = session.resolveChoice(0, acceptOption.value)
    resp = acceptExtraPlacement(session, resp)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.options?.some((o) => o.value === 'forest')).toBe(true)

    const woodBefore = resp.state.players[0]!.resources.wood
    resp = session.resolveChoice(0, 'forest')
    expect(resp.ok).toBe(true)

    const forest = resp.state.actionSpaces.find((s) => s.id === 'forest')!
    // Smallest at-home worker (id '3' — worker 1 is held, worker 2 is on
    // meeting-place) takes the re-opened forest space.
    expect(forest.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '3')).toBe(true)
    expect(forest.takenBy.some((t) => t.workerId === '1')).toBe(false)
    expect(resp.state.players[0]!.resources.wood).toBeGreaterThan(woodBefore)
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBe('1')
  })

  it('case 7 — return home releases the card-held worker', () => {
    const session = setup({ activeWorkers: 3 })
    simulatePlacement(session, 0, 'forest', '1')

    // Golden-path buy + accept + place on clay-pit, matching case 1.
    let resp = buyC22ViaMeetingPlace(session)
    if (resp.interaction.stateId !== 'wait') throw new Error('expected accept/skip choice')
    const acceptOption = (resp.interaction.request.options ?? []).find((o) => o.value !== '__skip__')!
    resp = session.resolveChoice(0, acceptOption.value)
    resp = acceptExtraPlacement(session, resp)
    if (resp.interaction.stateId !== 'wait') throw new Error('expected place-farmer choice')
    resp = session.resolveChoice(0, 'clay-pit')
    expect(getWorkerHeldOnCard(resp.state.players[0]!, CARD_ID)).toBe('1')

    // Drive the central return-home path directly (same pattern as
    // card-held-return-home.test.ts). This clears every held worker.
    session.withCtx(() => (session as unknown as { continueReturnHomeHooks: () => void }).continueReturnHomeHooks())

    const afterState = session.getState().state
    expect(getWorkerHeldOnCard(afterState.players[0]!, CARD_ID)).toBeUndefined()
    // All 3 active workers are home again (the 3 action-space takenBy lists
    // are cleared as part of the same hook).
    expect(workersAvailable(afterState, afterState.players[0]!)).toBe(3)
  })

  it('case 8 — buying C22 after C23 day-laborer removes the fake lessons worker', () => {
    const session = setup({ activeWorkers: 4 })
    const state = session.getState().state
    const player = state.players[0]!
    player.minorPlayed.push('C023_JobContract')
    session.loadState(state)
    simulatePlacement(session, 0, 'day-laborer', '1')
    const withDayLaborer = session.getState().state
    const lessons = withDayLaborer.actionSpaces.find((s) => s.id === 'lessons')!
    addSyntheticLinkedOccupancyRef(lessons, player.id, '1', 'C023_JobContract')
    session.loadState(withDayLaborer)

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOption).toBeDefined()

    resp = session.resolveChoice(0, acceptOption!.value)
    expect(resp.ok).toBe(true)

    const dayLaborer = resp.state.actionSpaces.find((s) => s.id === 'day-laborer')!
    const lessonsAfter = resp.state.actionSpaces.find((s) => s.id === 'lessons')!
    expect(dayLaborer.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
    expect(lessonsAfter.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
  })

  it('case 8b — C23 cleanup keeps synthetic occupancy for a different linked worker', () => {
    const session = setup({ activeWorkers: 5 })
    simulatePlacement(session, 0, 'day-laborer', '1')
    const withDayLaborer = session.getState().state
    const lessons = withDayLaborer.actionSpaces.find((s) => s.id === 'lessons')!
    addSyntheticLinkedOccupancyRef(lessons, withDayLaborer.players[0]!.id, '2', 'C023_JobContract')
    session.loadState(withDayLaborer)

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOption).toBeDefined()

    resp = session.resolveChoice(0, acceptOption!.value)
    expect(resp.ok).toBe(true)

    const lessonsAfter = resp.state.actionSpaces.find((s) => s.id === 'lessons')!
    const remaining = lessonsAfter.takenBy.find((t) => t.playerId === 'p1')
    expect(remaining?.workerId).toBe('2')
    expect(isSyntheticLinkedOccupancy(remaining, { linkedWorkerId: '2' })).toBe(true)
  })

  it('case 9 — C23 cleanup preserves a real lessons worker', () => {
    const session = setup({ activeWorkers: 5 })
    simulatePlacement(session, 0, 'day-laborer', '1')
    const withDayLaborer = session.getState().state
    const lessonsBefore = withDayLaborer.actionSpaces.find((s) => s.id === 'lessons')!
    addSyntheticLinkedOccupancyRef(lessonsBefore, withDayLaborer.players[0]!.id, '1', 'C023_JobContract')
    addWorkerRef(lessonsBefore, withDayLaborer.players[0]!.id, '4')
    session.loadState(withDayLaborer)

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOption).toBeDefined()

    resp = session.resolveChoice(0, acceptOption!.value)
    expect(resp.ok).toBe(true)

    const forest = resp.state.actionSpaces.find((s) => s.id === 'forest')!
    const lessons = resp.state.actionSpaces.find((s) => s.id === 'lessons')!
    const dayLaborer = resp.state.actionSpaces.find((s) => s.id === 'day-laborer')!
    expect(forest.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
    expect(dayLaborer.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
    expect(lessons.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '1')).toBe(false)
    expect(lessons.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '4')).toBe(true)
  })

  it('case 10 — C23 fake lessons worker stays when C22 recalls a non-day-laborer worker', () => {
    const session = setup({ activeWorkers: 5 })
    const state = session.getState().state
    const player = state.players[0]!
    player.minorPlayed.push('C023_JobContract')
    session.loadState(state)

    simulatePlacement(session, 0, 'forest', '1')
    simulatePlacement(session, 0, 'day-laborer', '2')
    const withDayLaborer = session.getState().state
    const lessons = withDayLaborer.actionSpaces.find((s) => s.id === 'lessons')!
    addSyntheticLinkedOccupancyRef(lessons, player.id, '2', 'C023_JobContract')
    session.loadState(withDayLaborer)

    let resp = buyC22ViaMeetingPlace(session)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    const acceptOption = resp.interaction.request.options?.find((o) => o.value !== '__skip__')
    expect(acceptOption).toBeDefined()

    resp = session.resolveChoice(0, acceptOption!.value)
    expect(resp.ok).toBe(true)

    const forest = resp.state.actionSpaces.find((s) => s.id === 'forest')!
    const dayLaborer = resp.state.actionSpaces.find((s) => s.id === 'day-laborer')!
    const lessonsAfter = resp.state.actionSpaces.find((s) => s.id === 'lessons')!
    expect(forest.takenBy.some((t) => t.playerId === 'p1')).toBe(false)
    expect(dayLaborer.takenBy.some((t) => t.playerId === 'p1' && t.workerId === '2')).toBe(true)
    const remaining = lessonsAfter.takenBy.find((t) => t.playerId === 'p1')
    expect(remaining?.workerId).toBe('2')
    expect(isSyntheticLinkedOccupancy(remaining, { linkedWorkerId: '2' })).toBe(true)
  })
})

describe('ae-negative-32-placement', () => {
  const { sessions, save, ok, make, choose, finish, ready, action, buy, accept, chair, firstChair } = audit32Placement
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('C022 N1 actual first placed adult is held after paying reed and another person immediately places without collecting the first resource twice', () => { const s = chair(), steps = firstChair(s), p = accept(s, steps.purchase, 'C022_BasketChair'); assert.equal(p.state.players[0]!.resources.reed, 0); assert.equal(getWorkerHeldOnCard(p.state.players[0]!, 'C022_BasketChair'), steps.first.state.actionSpaces.find(a => a.id === 'forest')!.takenBy[0]!.workerId); assert.equal(p.state.actionSpaces.find(a => a.id === 'forest')!.takenBy.length, 0); const placing = accept(s, p, 'C022_BasketChair'), r = finish(s, ok(s.resolveChoice(0, 'day-laborer'))); assert.deepEqual([r.state.players[0]!.resources.wood, r.state.players[0]!.resources.food], [3, 102]); assert.equal(r.state.actionSpaces.find(a => a.id === 'day-laborer')!.takenBy.length, 1); assert.equal(workersAvailable(r.state, r.state.players[0]!), 0); save('C022-N1', { steps, p, placing, r }); });
  it('C022 N2 declining the recall and lacking reed preserve the actual first placement', () => { const s = chair(), steps = firstChair(s), r = finish(s, choose(s, steps.purchase, o => o.value === '__skip__')); assert.equal(getWorkerHeldOnCard(r.state.players[0]!, 'C022_BasketChair'), undefined); assert.equal(r.state.actionSpaces.find(a => a.id === 'forest')!.takenBy.length, 1); assert.equal(workersAvailable(r.state, r.state.players[0]!), 1); const t = chair(3, 0), poor = firstChair(t); assert.ok(poor.purchase.state.players[0]!.minorHand.includes('C022_BasketChair')); assertRejectedUnchanged(t, () => t.resolveChoice(0, 'C022_BasketChair')); assert.equal(poor.purchase.state.actionSpaces.find(a => a.id === 'forest')!.takenBy.length, 1); save('C022-N2', { steps, r, poor }); });
  it('C022 N3 first Meeting Place cannot recall and a real growth newborn remains on its space when the first adult is recalled', () => { const s = chair(2), own = finish(s, buy(s, 'C022_BasketChair')); assert.equal(getWorkerHeldOnCard(own.state.players[0]!, 'C022_BasketChair'), undefined); assert.equal(own.state.actionSpaces.find(a => a.id === 'meeting-place')!.takenBy.length, 1); const q = make('C022_BasketChair', false, state => { state.players[0]!.rooms = 3; state.players[0]!.roomTiles.push({ row: 1, col: 1 }); state.players[0]!.resources.reed = 1; state.players[0]!.minorHand = ['C022_BasketChair', 'C016_FieldFences']; }), growth = action(q, 0, 'wish-children'); assert.equal(familySize(growth.state.players[0]!), 3); assert.ok(growth.state.players[0]!.minorHand.includes('C022_BasketChair')); action(q, 1, 'grain-seeds'); ready(q); const purchase = buy(q, 'C022_BasketChair'), recalled = finish(q, accept(q, purchase, 'C022_BasketChair')), refs = recalled.state.actionSpaces.find(a => a.id === 'wish-children')!.takenBy; assert.equal(refs.length, 1); assert.equal(recalled.state.players[0]!.workers.find(w => w.id === refs[0]!.workerId)!.isNewborn, true); assert.ok(getWorkerHeldOnCard(recalled.state.players[0]!, 'C022_BasketChair')); save('C022-N3', { own, growth, purchase, recalled }); });
})
