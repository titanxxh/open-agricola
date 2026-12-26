import assert from 'node:assert/strict'
import { afterEach, it, describe } from 'vitest'
import * as audit44Cards from './_helpers/audit/ae-negative-44-cards'
import { expect } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

describe('ae-negative-44-cards', () => {
  const { sessions, save, ok, make, finish, ready } = audit44Cards
  afterEach(() => sessions.splice(0).forEach(s => s.dispose()))
  it('D090 N1 Farmland and Cultivation each pay one food for exactly two fields', () => { for (const space of ['farmland', 'cultivation']) { const s = make('D090_PlowMaker', undefined, true, 14), r = finish(s, ok(s.takeAction(0, space))); assert.equal(r.state.players[0]!.fields.length, 2); assert.equal(r.state.players[0]!.resources.food, 99); save(`D090-N1-${space}`, r) } })
  it('D090 N2 decline or zero food gives one ordinary field and unrelated Grain Seeds gives none', () => { const s = make('D090_PlowMaker'), r = finish(s, ok(s.takeAction(0, 'farmland')), false); assert.equal(r.state.players[0]!.fields.length, 1); assert.equal(r.state.players[0]!.resources.food, 100); const c = make('D090_PlowMaker', st => { st.players[0]!.resources.food = 0 }), cr = finish(c, ok(c.takeAction(0, 'farmland')), false); assert.equal(cr.state.players[0]!.fields.length, 1); assert.equal(cr.state.players[0]!.resources.food, 0); const d = make('D090_PlowMaker'), dr = finish(d, ok(d.takeAction(0, 'grain-seeds'))); assert.equal(dr.state.players[0]!.fields.length, 0); assert.equal(dr.state.players[0]!.resources.food, 100); save('D090-N2', { r, cr, dr }) })
  it('D090 N3 genuine second placement still grants paid extra field', () => { const s = make('D090_PlowMaker'); finish(s, ok(s.takeAction(0, 'grain-seeds')), false); ready(s); finish(s, ok(s.takeAction(1, 'day-laborer')), false); ready(s); const r = finish(s, ok(s.takeAction(0, 'farmland'))); assert.equal(r.state.players[0]!.fields.length, 2); assert.equal(r.state.players[0]!.resources.food, 99); save('D090-N3', r) })
})

it('is offered when the first new field opens the way to the second', () => {
  const session = mixedSession(5, (_, player) => {
    player.occupationPlayed = ['D090_PlowMaker']
    player.fields = [{ row: 0, col: 0, stacks: [] }]
  })
  ok(resolveNonSkipChoice(session, ok(session.takeAction(0, 'farmland'))))
  ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
  const player = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })).state.players[0]!
  expect(player.fields).toHaveLength(3)
  expect(player.resources.food).toBe(9)
})

it.each([
  [1, 10, [], true], [0, 10, [], false], [1, 0, [], false],
  [1, 2, ['C037_DwellingMound'], true],
])('on Cultivation with %i plowable tile(s), %i food and %j it is offered: %s', (free, food, minors, offered) => {
  const session = mixedSession(12, (state, player) => {
    player.occupationPlayed = ['D090_PlowMaker']
    player.minorPlayed = minors
    Object.assign(player.resources, { food, grain: 1 })
    revealSpace(state, 'cultivation')
    player.fields = [0, 1, 2].flatMap(row => [0, 1, 2, 3, 4].map(col => ({ row, col, stacks: [] })))
      .filter(({ row, col }) => !player.roomTiles.some(room => room.row === row && room.col === col)).slice(free)
  })
  const { interaction } = ok(session.takeAction(0, 'cultivation'))
  expect(interaction.stateId === 'wait' && interaction.sourceCard === 'D090_PlowMaker').toBe(offered)
})
