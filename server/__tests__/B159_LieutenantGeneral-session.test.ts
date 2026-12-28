import assert from 'node:assert/strict'
import { afterEach, it, describe, expect } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit30Native from './_helpers/audit/ae-negative-30-native'

describe('ae-negative-30-native', () => {
  const { sessions, commands, save, make, take, select, finish, play, undo, res, plow } = audit30Native
  afterEach(() => { sessions.splice(0).forEach(s => s.dispose()); commands.splice(0); });
  it('B159 N1 real purchase and adjacent opponent plow grant food through13 and grain at14', () => { const b = make('B159_LieutenantGeneral', undefined, false), bought = finish(b, play(b, 'B159_LieutenantGeneral')), u = undo(b); for (const round of [13, 14]) {
      const s = make('B159_LieutenantGeneral', st => { st.currentPlayerIndex = 1; st.players[1]!.fields = [{ row: 0, col: 1, stacks: [] }]; }, true, round), r = plow(s, 1);
      res(r, { food: round === 13 ? 101 : 100, grain: round === 14 ? 1 : 0 });
      assert.equal(r.state.players[1]!.fields.length, 2);
      save(`B159-N1-${round}`, { bought, u, r });
  } });
  it('B159 N2 first field self plow and held card exclude the opponent reward', () => { for (const mode of ['first', 'self', 'hand']) {
      const a = mode === 'self' ? 0 : 1, s = make('B159_LieutenantGeneral', st => { st.currentPlayerIndex = a; if (mode !== 'first')
          st.players[a]!.fields = [{ row: 0, col: 1, stacks: [] }]; }, mode !== 'hand', 13), r = plow(s, a, mode === 'first' ? { row: 0, col: 1 } : { row: 0, col: 2 });
      res(r, { food: 100, grain: 0 });
      save(`B159-N2-${mode}`, r);
  } });
  it('B159 N3 disconnected plow rejects then a real adjacent retry pays once', () => { const s = make('B159_LieutenantGeneral', st => { st.currentPlayerIndex = 1; st.players[1]!.fields = [{ row: 0, col: 1, stacks: [] }]; }, true, 13), p = take(s, 1, 'farmland'), bad = assertRejectedUnchanged(s, () => s.commitSelectionChoice(1, { tile: { row: 0, col: 4 } })), r = finish(s, select(s, 1, { tile: { row: 0, col: 2 } })); res(r, { food: 101 }); save('B159-N3', { p, bad, r }); });
})

describe('B159_LieutenantGeneral pays only for fields placed next to a field', () => {
  const sessions: GameSession[] = []
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  const ownerFoodAfterNewlyPlowedField = (tile: { row: number; col: number }) => {
    const s = createWorkSession({ seed: 9308, options: { playerCount: 4 }, configure: state => {
      state.round = 8
      state.currentPlayerIndex = 1
      state.players.forEach((p, i) => {
        setWorkersAtHome(state, p, i < 2 ? 2 : 0)
        p.minorHand = ['__test_placeholder__']; p.occupationHand = ['__test_placeholder__']; p.minorPlayed = []; p.occupationPlayed = []; p.improvements = []
        p.cardStates = {}; p.fields = []; p.pastures = []; p.fenceSegments = []; p.stableTiles = []
        Object.assign(p.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0 })
      })
      state.players[0]!.occupationPlayed = ['B159_LieutenantGeneral']
      const opponent = state.players[1]!
      opponent.minorHand = ['C017_NewlyPlowedField']
      opponent.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [] }))
    } })
    sessions.push(s)
    let r: SessionResponse = s.takeAction(1, 'meeting-place')
    for (let i = 0; i < 8 && r.ok && r.interaction.stateId === 'wait'; i++) {
      const { request, playerIndex } = r.interaction
      if (request.kind === 'confirm-next-player') break
      if (request.kind === 'confirm-player-switch') { r = s.resolveChoice(request.fromPlayerIndex, 'confirm'); continue }
      if (request.kind === 'farm-select') { r = s.commitSelectionChoice(1, { tile }); continue }
      const options = request.kind === 'choice' || request.kind === 'select-trigger' ? request.options : []
      const option = options.find(o => o.value.includes('C017')) ?? options.find(o => o.value !== '__skip__' && o.value !== '__pass__')
      if (!option) break
      r = s.resolveChoice(playerIndex, option.value)
    }
    expect(r.ok, r.ok ? '' : r.error).toBe(true)
    expect(s.state.players[1]!.fields).toHaveLength(4)
    return s.state.players[0]!.resources.food
  }

  it('a field next to the existing fields pays 1 food', () => {
    expect(ownerFoodAfterNewlyPlowedField({ row: 1, col: 1 })).toBe(11)
  })

  it('a field away from the existing fields pays nothing', () => {
    expect(ownerFoodAfterNewlyPlowedField({ row: 2, col: 4 })).toBe(10)
  })
})
