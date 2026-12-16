import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { setWorkersAtHome } from '../../shared/domain/player'
import { getFenceCount } from '../../shared/actions/effects/fencing'
import { readCardResourceStats } from '../../shared/cards/helpers/card-state'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { revealRoundSpaces } from './_helpers/session-fixtures'

import '../../shared/cards/C/C016_FieldFences'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit29Farm from './_helpers/audit/ae-negative-29-farm'

const CARD_ID = 'C016_FieldFences'

const setup = (opts: { wood: number; withField?: boolean; food?: number }) => {
  const session = new GameSession(42)
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.players = state.players.slice(0, 2)
  state.currentPlayerIndex = 0
  state.round = 1

  const player = state.players[0]!
  setWorkersAtHome(state, player, 2)
  player.resources = {
    ...player.resources,
    wood: opts.wood,
    food: opts.food ?? 2,
  }
  player.minorHand = [CARD_ID]

  if (opts.withField) {
    player.fields = [{ row: 0, col: 1, stacks: [] }]
  }

  session.loadState(state)
  return session
}

const playC16 = (session: GameSession): void => {
  let resp = session.takeAction(0, 'meeting-place')
  expect(resp.ok).toBe(true)

  let safety = 0
  while (resp.interaction.stateId === 'wait' && safety < 12) {
    safety += 1
    if (resp.interaction.request.kind !== 'choice') break
    const opts = (resp.interaction.request.options ?? []).map((o) => o.value)
    const cardOption = opts.find((v) => v === `minor:${CARD_ID}`)
    if (cardOption) {
      resp = session.resolveChoice(0, cardOption)
      continue
    }
    const acceptOption = opts.find((v) => v !== '__skip__')
    if (acceptOption) {
      resp = session.resolveChoice(0, acceptOption)
      continue
    }
    break
  }
  expect(resp.ok).toBe(true)
}

describe('C16 FieldFences session', () => {
  it('costs 2 food and triggers an optional fencing prompt', () => {
    const session = setup({ wood: 4, withField: false, food: 2 })
    playC16(session)
    const state = session.getState().state
    const player = state.players[0]!
    expect(player.minorPlayed).toContain(CARD_ID)
    expect(player.resources.food).toBe(0)
    expect(session.getState().interaction.stateId).toBe('wait')
  })

  it('field-adjacent edges are free of wood; non-adjacent edges still cost wood', () => {
    const session = setup({ wood: 3, withField: true })
    playC16(session)

    const resp = session.commitSelectionChoice(0, {
      edges: ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1'],
      palisadeEdges: [],
    })
    expect(resp.ok).toBe(true)

    const player = resp.state.players[0]!
    expect(getFenceCount(player)).toBe(4)
    expect(player.resources.wood).toBe(0)
    expect(player.pastures).toHaveLength(1)
    expect(readCardResourceStats(player, CARD_ID)?.saved).toEqual({ wood: 1 })
  })

  it('without C16 the same selection costs full 4 wood (no discount)', () => {
    const session = setup({ wood: 4, withField: true, food: 0 })
    const state = session.getState().state
    const player = state.players[0]!
    player.minorHand = []
    revealRoundSpaces(state, 'fencing')
    session.loadState(state)

    let resp = session.takeAction(0, 'fencing')
    expect(resp.ok).toBe(true)
    resp = session.commitSelectionChoice(0, {
      edges: ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1'],
      palisadeEdges: [],
    })
    expect(resp.ok).toBe(true)
    const after = resp.state.players[0]!
    expect(after.resources.wood).toBe(0)
    expect(getFenceCount(after)).toBe(4)
    expect(readCardResourceStats(after, CARD_ID)).toBeUndefined()
  })

  it('three field-adjacent + one non-adjacent: pays 1 wood for non-adjacent only', () => {
    const session = setup({ wood: 1, withField: true })
    const state = session.getState().state
    const player = state.players[0]!
    player.fields = [
      { row: 0, col: 0, stacks: [] },
      { row: 0, col: 2, stacks: [] },
      { row: 1, col: 1, stacks: [] },
    ]
    session.loadState(state)

    playC16(session)

    const resp = session.commitSelectionChoice(0, {
      edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'],
      palisadeEdges: [],
    })
    expect(resp.ok).toBe(true)
    const after = resp.state.players[0]!
    expect(after.resources.wood).toBe(0)
    expect(getFenceCount(after)).toBe(4)
  })

  it('after C16 fencing completes, the field-adjacent discount is no longer active', () => {
    const session = setup({ wood: 5, withField: true })
    playC16(session)

    let resp = session.commitSelectionChoice(0, {
      edges: ['H-0-0', 'H-1-0', 'V-0-0', 'V-0-1'],
      palisadeEdges: [],
    })
    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.wood).toBe(2)

    while (resp.interaction.stateId === 'wait' && resp.interaction.request.kind === 'confirm-player-switch') {
      resp = confirmPlayerSwitch(session)
    }

    const after = session.getState().state.players[0]!
    const flag = after.cardStates?.[CARD_ID]?.extraData?.c16Active
    expect(flag).toBeFalsy()
  })
})

describe('ae-negative-29-farm', () => {
  const { sessions, save, ok, finish, ready, action, choose, buy, accept, fences, fieldfence } = audit29Farm
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()));
  it('C016 N1 actual two food purchase discounts only the adjacent field edge and builds a legal four fence pasture for three wood', () => { const s = fieldfence(), purchase = buy(s, 'C016_FieldFences'), p = accept(s, purchase); assert.equal(p.state.players[0]!.resources.food, 0); assert.ok(p.interaction.stateId === 'wait' && p.interaction.request.kind === 'farm-select'); const r = finish(s, fences(s)); assert.deepEqual([r.state.players[0]!.resources.wood, r.state.players[0]!.fenceSegments.length, r.state.players[0]!.pastures.length], [0, 4, 1]); save('C016-N1', { purchase, p, r }); });
  it('C016 N2 optional decline leaves wood and later ordinary fencing receives no persistent field edge discount', () => { const s = fieldfence(2, 4), purchase = buy(s, 'C016_FieldFences'), decline = finish(s, choose(s, purchase, o => o.value === '__skip__')); assert.deepEqual([decline.state.players[0]!.resources.food, decline.state.players[0]!.resources.wood, decline.state.players[0]!.fenceSegments.length], [0, 4, 0]); action(s, 1, 'grain-seeds'); ready(s); const p = ok(s.takeAction(0, 'fencing')), r = finish(s, fences(s)); assert.equal(r.state.players[0]!.resources.wood, 0); save('C016-N2', { purchase, decline, p, r }); });
  it('C016 N3 lacking the printed food cannot buy and fences without a neighboring field cost all four wood', () => { const s = fieldfence(1, 4), poor = buy(s, 'C016_FieldFences'); assert.ok(poor.state.players[0]!.minorHand.includes('C016_FieldFences')); const bad = assertRejectedUnchanged(s, () => s.resolveChoice(0, 'C016_FieldFences')); const t = fieldfence(2, 4, false), purchase = buy(t, 'C016_FieldFences'), p = accept(t, purchase), r = finish(t, fences(t)); assert.equal(r.state.players[0]!.resources.wood, 0); assert.equal(r.state.players[0]!.fenceSegments.length, 4); save('C016-N3', { poor, bad, purchase, p, r }); });
})
