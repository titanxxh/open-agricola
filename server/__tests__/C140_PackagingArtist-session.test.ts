import type { GameSession as SessionRuleOwner } from '../game/authoritative-session'
import { describe, expect, it, afterEach, onTestFinished } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { getCardEffect } from '../../shared/cards/card-effects'
import { executeCardListener, getRegisteredCardListeners, type CardListenerContext } from '../../shared/cards/card-listeners'
import { emptyResources } from '../../shared/contract/state-constants'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { setWorkersAtHome } from '../../shared/domain/player'

import '../../shared/cards/C/C140_PackagingArtist'
import type { ActionFlow } from '../../shared/contract/types'
import assert from 'node:assert/strict'
import * as audit53Cards from './_helpers/audit/ae-negative-53-cards'

const CARD_ID = 'C140_PackagingArtist'

const findListener = (ruleOwner: SessionRuleOwner, id: string) =>
  ruleOwner.withCtx(() => getRegisteredCardListeners()).find((l) => l.id === id)

const setupMajorImprovementAffordable = () => {
  const session = new GameSession(42)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1

  const p1 = state.players[0]!
  setWorkersAtHome(state, p1, 2)
  p1.occupationPlayed = [CARD_ID]
  p1.resources = {
    ...p1.resources,
    grain: 0, food: 0, wood: 0, clay: 0, reed: 2, stone: 2,
  }
  if (!state.availableMajorImprovements.includes('Major_Basket')) {
    state.availableMajorImprovements.push('Major_Basket')
  }
  p1.minorHand = ['__test_placeholder__']
  p1.occupationHand = ['__test_placeholder__']
  state.players[1]!.minorHand = ['__test_placeholder__']
  state.players[1]!.occupationHand = ['__test_placeholder__']
  revealRoundSpaces(state, 'major-improvement')
  session.loadState(state)
  return session
}

const setupMajorImprovementWithBakeProvider = () => {
  const session = new GameSession(42)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1

  const p1 = state.players[0]!
  setWorkersAtHome(state, p1, 2)
  p1.occupationPlayed = [CARD_ID]
  p1.improvements = [...(p1.improvements ?? []), 'Major_Fireplace1']
  p1.resources = {
    ...p1.resources,
    grain: 1, wood: 0, clay: 0, reed: 0, stone: 0, food: 0,
  }
  p1.minorHand = ['__test_placeholder__']
  p1.occupationHand = ['__test_placeholder__']
  state.players[1]!.minorHand = ['__test_placeholder__']
  state.players[1]!.occupationHand = ['__test_placeholder__']
  revealRoundSpaces(state, 'major-improvement')
  session.loadState(state)
  return session
}

describe('C140_PackagingArtist session', () => {
  it('onBuy grants 1 grain', () => {
    const session = new GameSession(42)
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    session.loadState(state)
    const effect = session.withCtx(() => getCardEffect(CARD_ID))
    expect(effect).toBeDefined()
    const flow = session.withCtx(() => effect!.onBuy!(state, state.players[0]!))
    expect(flow).toBeDefined()
    expect((flow as Extract<ActionFlow, { type: 'leaf' }>).actionId).toBe('gain')
    expect((flow as Extract<ActionFlow, { type: 'leaf' }>).params).toEqual({ grain: 1 })
    expect((flow as Extract<ActionFlow, { type: 'leaf' }>).sourceCard).toBe(CARD_ID)
  })

  it.each([
    { types: ['minor'] },
    { types: ['major', 'minor'] },
  ])('offers baking for improvement types $types', ({ types }) => {
    const session = new GameSession(42)
    const listener = findListener(session, 'C140-packaging-artist-replace-minor-improvement')
    expect(listener).toBeDefined()
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    const result = session.withCtx(() => executeCardListener(listener!, {
      state,
      player,
      actionId: 'improvement',
      phase: 'computeReplace',
      params: { types },
    } as unknown as CardListenerContext))
    expect(result).toBeDefined()
    expect(result!.decline).toBe(true)
    const leaf = result!.alternativeFlow as Extract<ActionFlow, { type: 'leaf' }>
    expect(leaf.type).toBe('leaf')
    expect(leaf.actionId).toBe('bake-bread')
    expect(leaf.sourceCard).toBe(CARD_ID)
  })

  it('computeReplace is silent when trueAction=false', () => {
    const session = new GameSession(42)
    const listener = findListener(session, 'C140-packaging-artist-replace-minor-improvement')
    expect(listener).toBeDefined()
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    const result = session.withCtx(() => executeCardListener(listener!, {
      state,
      player,
      actionId: 'improvement',
      phase: 'computeReplace',
      trueAction: false,
    } as unknown as CardListenerContext))
    expect(result).toBeUndefined()
  })

  it('does not offer baking again after choosing the original improvement', () => {
    const session = new GameSession(42)
    const listener = findListener(session, 'C140-packaging-artist-replace-minor-improvement')
    expect(listener).toBeDefined()
    const state = session.getState().state
    state.players = state.players.slice(0, 2)
    const player = state.players[0]!
    player.occupationPlayed.push(CARD_ID)
    session.loadState(state)

    const result = session.withCtx(() => executeCardListener(listener!, {
      state,
      player,
      actionId: 'improvement',
      phase: 'computeReplace',
      actionContext: { checkedReplaceAction: true },
    } as unknown as CardListenerContext))
    expect(result).toBeUndefined()
  })

  it('session: Major Improvement space inserts a C140 bake-bread XOR alternative', () => {
    const session = setupMajorImprovementWithBakeProvider()
    const resp = session.takeAction(0, 'major-improvement')
    expect(resp.ok).toBe(true)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return

    const options = resp.interaction.request.options ?? []
    const bakeAlternative = options.find((o) => o.sourceCard === CARD_ID)
    expect(bakeAlternative).toBeDefined()
    expect(bakeAlternative!.labelKey).toBe('actions.bake-bread.name')
    expect(options.some((o) => o.sourceCard !== CARD_ID)).toBe(true)
  })

  it('session: choosing bake-bread alternative converts 1 grain to 2 food via Fireplace1', () => {
    const session = setupMajorImprovementWithBakeProvider()
    const resp1 = session.takeAction(0, 'major-improvement')
    expect(resp1.interaction.stateId).toBe('wait')
    if (resp1.interaction.stateId !== 'wait') return

    const bake = resp1.interaction.request.options?.find((o) => o.sourceCard === CARD_ID)
    expect(bake).toBeDefined()
    const resp2 = session.resolveChoice(0, bake!.value)
    expect(resp2.ok).toBe(true)
    expect(resp2.interaction.stateId).toBe('wait')
    if (resp2.interaction.stateId !== 'wait') return

    const rateOpt = resp2.interaction.request.options?.find((o) => o.value === 'Major_Fireplace1')
    expect(rateOpt).toBeDefined()
    const resp3 = session.resolveChoice(0, rateOpt!.value)
    expect(resp3.ok).toBe(true)

    const p1 = resp3.state.players[0]!
    expect(p1.resources.grain).toBe(0)
    expect(p1.resources.food).toBe(2)
  })

  it('session: original major-improvement branch resolves without infinite C140 XOR re-entry', () => {
    const session = setupMajorImprovementAffordable()
    const resp = session.takeAction(0, 'major-improvement')
    expect(resp.ok).toBe(true)

    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.spaceId).toBe('__subflow:confirm-next-player')

    const p1 = resp.state.players[0]!
    expect(p1.improvements).toContain('Major_Basket')
    expect(p1.resources.reed).toBe(0)
    expect(p1.resources.stone).toBe(0)
  })
})

describe('Packaging Artist when no improvement is affordable', () => {
  function setup({ grain = 0, oven = false, pottery = false, veto = false } = {}) {
    const session = createWorkSession({
      seed: 4233,
      options: { playerCount: 2 },
      configure(state) {
        state.round = 8
        const player = state.players[0]!
        player.occupationPlayed = [CARD_ID]
        player.minorHand = ['A014_CarpentersHammer']
        player.resources = { ...emptyResources, grain }
        if (oven) {
          player.improvements = ['Major_ClayOven']
          state.availableMajorImprovements = state.availableMajorImprovements.filter(id => id !== 'Major_ClayOven')
        }
        if (pottery) {
          player.minorPlayed = ['D066_PotterCeramics']
          player.resources.clay = 1
        }
        if (veto) {
          player.occupationPlayed.push('A097_Freshman', 'E101_Blighter')
          player.occupationHand = ['A158_CulinaryArtist']
        }
      },
    })
    onTestFinished(() => session.dispose())
    return session
  }

  it.each([
    { reason: 'no oven', grain: 1 },
    { reason: 'no grain', oven: true },
    { reason: 'an occupation blocked by Blighter', veto: true },
  ])('does not open Major Improvement with $reason', scenario => {
    const session = setup(scenario)
    expect(session.getActionAvailability(0)['major-improvement']).toBe(false)
    assertRejectedUnchanged(session, () => session.takeAction(0, 'major-improvement'))
  })

  it('lets Potter Ceramics supply the missing grain before baking', () => {
    const session = setup({ oven: true, pottery: true })
    const entered = session.takeAction(0, 'major-improvement')
    const bake = getChoiceOptions(entered).find(o => o.sourceCard === CARD_ID && !o.disabled)
    assert.ok(bake)
    const offered = session.resolveChoice(0, bake.value)
    const trade = getChoiceOptions(offered).find(o => o.sourceCard === 'D066_PotterCeramics' && !o.disabled)
    assert.ok(trade)
    const paid = session.resolveChoice(0, trade.value)
    expect(paid.ok, paid.error).toBe(true)
    expect(paid.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    expect(paid.state.players[0]!.resources).toMatchObject({ clay: 0, grain: 0, food: 5 })
  })
})

describe('ae-negative-53-cards', () => {
  const { sessions, save, ok, make, finish, lesson, resources, improvement, bake } = audit53Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('C140 N1 actual first Lessons grants exactly one grain', () => { const s = make('C140_PackagingArtist', undefined, false), r = finish(s, lesson(s, 'C140_PackagingArtist'), false); resources(r, { grain: 1, food: 100 }); save('C140-N1', r) })
  it('C140 N2 Meeting Place and Major Improvement can replace improvement with a real one-grain Fireplace bake', () => { for (const space of ['meeting-place', 'major-improvement']) { const s = make('C140_PackagingArtist', st => { st.players[0]!.resources.grain = 1; st.players[0]!.improvements = ['Major_Fireplace1']; st.availableMajorImprovements = [] }), p = ok(s.takeAction(0, space)), r = bake(s, p); resources(r, { grain: 0, food: 102 }); assert.deepEqual(r.state.players[0]!.minorPlayed, []); save(`C140-N2-${space}`, { p, r }) } })
  it('C140 N3 original paid minor branch remains usable and nonimprovement or unplayed card cannot bake', () => { const s = make('C140_PackagingArtist', st => { st.players[0]!.resources.clay = 1; st.players[0]!.minorHand = ['A050_MilkJug'] }), r = finish(s, improvement(s, 'A050_MilkJug'), false); resources(r, { clay: 0, grain: 0, food: 100 }); assert.ok(r.state.players[0]!.minorPlayed.includes('A050_MilkJug')); const c = make('C140_PackagingArtist'), cr = finish(c, ok(c.takeAction(0, 'grain-seeds')), false); resources(cr, { grain: 1, food: 100 }); const a = make('C140_PackagingArtist', st => { st.players[0]!.resources.grain = 1; st.players[0]!.improvements = ['Major_Fireplace1'] }, false), ar = finish(a, ok(a.takeAction(0, 'meeting-place')), false); resources(ar, { grain: 1, food: 100 }); save('C140-N3', { r, cr, ar }) })
})
