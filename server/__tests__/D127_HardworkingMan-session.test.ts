import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'

import '../../shared/cards/D/D127_HardworkingMan'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged, assertRuleOutcome, assertUndoRestored, confirmNext, undoRuleSnapshot } from './_helpers/negative-rule-audit'
import * as audit03MultiStep from './_helpers/audit/ae-negative-03-multi-step'

const CARD_ID = 'D127_HardworkingMan'

describe('D127_HardworkingMan session', () => {
  const setup = () => {
    const session = new GameSession(42)
    stabilizeRandomHands(session.state.players)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    state.currentPlayerIndex = 0
    state.round = 1
    state.roundPhase = 'work'

    const owner = state.players[0]!
    const opp = state.players[1]!
    owner.rooms = 2
    opp.rooms = 3
    owner.workersAvailable = 1
    opp.workersAvailable = 0
    owner.familySize = 1
    opp.familySize = 1
    owner.resources = {
      ...owner.resources,
      food: 5,
      wood: 5,
      clay: 5,
      stone: 5,
      reed: 5,
    }

    owner.occupationHand.push(CARD_ID)
    session.loadState(state)
    session.devPlayCard(0, CARD_ID)

    const updated = session.getState().state
    updated.currentPlayerIndex = 0
    updated.players[0]!.workersAvailable = 1
    session.loadState(updated)
    return session
  }

  it('onBuy registers a player action space', () => {
    const session = setup()
    const state = session.getState().state
    expect(state.actionSpaces.some((s) => s.id === CARD_ID)).toBe(true)
  })

  it('canBeExecutedByPlayer: only owner satisfies when other has more rooms', () => {
    const session = setup()
    const state = session.getState().state
    const space = state.actionSpaces.find((s) => s.id === CARD_ID)!
    const owner = state.players[0]!
    const opp = state.players[1]!
    expect(space.canBeExecutedByPlayer!(state, owner)).toBe(true)
    expect(space.canBeExecutedByPlayer!(state, opp)).toBe(false)
  })

  it('canBeExecutedByPlayer: false if any other player has equal or fewer rooms', () => {
    const session = setup()
    const state = session.getState().state
    const owner = state.players[0]!
    const opp = state.players[1]!
    opp.rooms = 2
    session.loadState(state)
    const refreshed = session.getState().state
    const space = refreshed.actionSpaces.find((s) => s.id === CARD_ID)!
    expect(space.canBeExecutedByPlayer!(refreshed, refreshed.players[0]!)).toBe(false)
    expect(owner.rooms).toBe(2)
  })

  it('execute returns an or-flow with three children (all three executable)', () => {
    const session = setup()
    const state = session.getState().state
    const space = state.actionSpaces.find((s) => s.id === CARD_ID)!
    const owner = state.players[0]!
    const result = space.execute({ state, player: owner, space })
    expect(result.type).toBe('flow')
    if (result.type !== 'flow') return
    expect(result.flow.type).toBe('or')
    if (result.flow.type !== 'or') return
    const ids = result.flow.children.map((c) => (c as { actionId: string }).actionId)
    expect(ids).toEqual(['day-laborer', 'construct', 'improvement'])
  })

  it('only day-laborer leaf: gain 2 food then __done__ resolves OR', () => {
    const session = setup()
    let state = session.getState().state
    const owner = state.players[0]!
    const beforeFood = owner.resources.food

    let resp = session.takeAction(0, CARD_ID)
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')

    if (resp.interaction.stateId !== 'wait') throw new Error('expected OR choice')
    const dayLaborerOption = resp.interaction.request.options?.find((o) =>
      typeof o.labelKey === 'string' && o.labelKey.includes('day-laborer'),
    ) ?? resp.interaction.request.options[0]
    resp = session.resolveChoice(0, dayLaborerOption!.value)
    expect(resp.ok).toBe(true)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.request.options?.some((o) => o.value === '__done__')).toBe(true)

    resp = session.resolveChoice(0, '__done__')
    expect(resp.ok).toBe(true)

    state = resp.state
    const finalOwner = state.players[0]!
    expect(finalOwner.resources.food).toBe(beforeFood + 2)
  })
})

describe('ae-negative-03-multi-step', () => {
  const { sessions, HARDWORKER, ok, wait, options, branch, hardworking } = audit03MultiStep
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  describe('Hardworking Man private multi-action space', () => {
    it.each([
      { alternative: 'baking', clay: 0, grain: 1 },
      { alternative: 'baking', clay: 2, grain: 1 },
      { alternative: 'Freshman', clay: 0, grain: 0 },
    ])('C140 cannot replace a major-only action via $alternative at $clay clay', ({ alternative, clay, grain }) => {
      const s = hardworking(state => {
        const owner = state.players[0]!
        owner.occupationPlayed.push('C140_PackagingArtist')
        if (alternative === 'Freshman') {
          owner.occupationPlayed.push('A097_Freshman')
          owner.occupationHand = ['A158_CulinaryArtist']
        } else {
          owner.improvements = ['Major_ClayOven']
          state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_ClayOven')
        }
        Object.assign(owner.resources, { grain, clay })
      })
      const entered = ok(s.takeAction(0, HARDWORKER))
      assert(!options(entered).some(o => o.sourceCard === 'C140_PackagingArtist'))
      let r = branch(s, entered, 'day-laborer')
      if (clay === 2) {
        const menu = branch(s, r, 'improvement')
        assert(options(menu).some(o => o.value === 'Major_Fireplace1'))
        r = ok(s.resolveChoice(0, 'Major_Fireplace1'))
        assert(r.state.players[0]!.improvements.includes('Major_Fireplace1'))
      }
      const done = ok(s.resolveChoice(0, '__done__'))
      expect(done.state.players[0]!.resources).toMatchObject({ food: 4, grain, clay: 0 })
      expect(done.state.players[0]!.occupationPlayed).not.toContain('A158_CulinaryArtist')
    })
    it('D127 N1 Major Improvement must not offer or allow a minor improvement', () => {
      const s = hardworking()
      const r = branch(s, ok(s.takeAction(0, HARDWORKER)), 'improvement')
      const minorOffered = options(r).some(o => o.value === 'A002_ShiftingCultivation')
      assertRuleOutcome({ minorOffered }, { minorOffered: false })
      const major = options(s.getState()).find(o => o.value === 'Major_Fireplace1')
      assert(major)
      const final = ok(s.resolveChoice(0, major.value))
      assert(final.state.players[0]!.improvements.includes('Major_Fireplace1'))
      assert.equal(final.state.players[0]!.resources.clay, 0)
    })
    it('D127 N1b Major Improvement must reject an actual minor purchase', () => {
      const s = hardworking()
      branch(s, ok(s.takeAction(0, HARDWORKER)), 'improvement')
      const r = s.resolveChoice(0, 'A002_ShiftingCultivation')
      assertRuleOutcome({ accepted: r.ok, passedMinor: r.state.players[1]!.minorHand.includes('A002_ShiftingCultivation'), food: r.state.players[0]!.resources.food },
        { accepted: false, passedMinor: false, food: 2 })
    })
    it('D127 N2 ties and a nonowner with fewer rooms cannot use the private space', () => {
      const tied = hardworking(state => { state.players[2]!.rooms = 2; state.players[2]!.roomTiles.pop() })
      assertRejectedUnchanged(tied, () => tied.takeAction(0, HARDWORKER))
      const other = hardworking(state => {
        state.players[0]!.rooms = 3; state.players[0]!.roomTiles.push({ row: 1, col: 1 })
        state.players[1]!.rooms = 2; state.players[1]!.roomTiles.pop()
      })
      confirmNext(other, ok(other.takeAction(0, 'grain-seeds')))
      assert.equal(other.state.currentPlayerIndex, 1)
      assertRejectedUnchanged(other, () => other.takeAction(1, HARDWORKER))
      ok(other.takeAction(1, 'forest'))
    })
    it('D127 N3 Day Laborer cannot be repeated and undo restores the placement and food', () => {
      const s = hardworking()
      const before = undoRuleSnapshot(s.getState())
      const entered = ok(s.takeAction(0, HARDWORKER))
      const day = options(entered).find(o => o.labelKey === 'actions.day-laborer.name')
      assert(day)
      const r = ok(s.resolveChoice(0, day.value))
      assert.equal(r.state.players[0]!.resources.food, 4)
      assert(!options(r).some(o => o.value === day.value))
      assertRejectedUnchanged(s, () => s.resolveChoice(0, day.value))
      ok(s.resolveChoice(0, '__done__'))
      assertUndoRestored(before, s.undoAction())
      const retry = branch(s, ok(s.takeAction(0, HARDWORKER)), 'day-laborer')
      assert.equal(retry.state.players[0]!.resources.food, 4)
    })
    it('D127 N4 building to a room tie still completes all three accepted subactions exactly once', () => {
      const s = hardworking()
      let r = branch(s, ok(s.takeAction(0, HARDWORKER)), 'construct')
      assert.equal(wait(r).request.kind, 'farm-select')
      r = ok(s.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }], stables: [] }))
      assert.equal(r.state.players[0]!.rooms, 3)
      assert.equal(r.state.players[0]!.resources.wood, 0)
      assert.equal(r.state.players[0]!.resources.reed, 0)
      r = branch(s, r, 'improvement')
      const major = options(r).find(o => o.value === 'Major_Fireplace1')
      assert(major)
      r = ok(s.resolveChoice(0, major.value))
      r = branch(s, r, 'day-laborer')
      assert.equal(r.state.players[0]!.resources.food, 4)
      assert.equal(r.state.players[0]!.resources.clay, 0)
      assert(r.state.players[0]!.improvements.includes('Major_Fireplace1'))
      assertRejectedUnchanged(s, () => s.resolveChoice(0, major.value))
    })
  })
})
