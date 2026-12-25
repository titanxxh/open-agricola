import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, offersCard, ok } from './_helpers/single-card-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F090_SunriseAdmirer'
type Tile = { row: number; col: number }
const start = (round: number, played: number, food: number, rooms: Tile[] = [], fields: Tile[] = []) => mixedSession(round, (s, p) => {
  p.occupationPlayed = [id]
  p.cardStates[id] = { extraData: { playedRound: played } }
  p.resources.food = food
  p.roomTiles.push(...rooms)
  p.rooms = p.roomTiles.length
  p.fields = fields.map(tile => ({ ...tile, stacks: [] }))
  for (const actor of s.players) markAllWorkersUsed(s, actor)
})

it('declining keeps the card for the next round', () => {
  const session = start(5, 5, 2)
  let r = ok(session.performRoundEnd())
  for (let i = 0; i < 6 && !offersCard(r, id); i++) r = ok(session.resolveChoice(r.interaction.stateId === 'wait' ? r.interaction.playerIndex : 0, 'confirm'))
  expect(offersCard(r, id)).toBe(true)
  r = ok(session.resolveChoice(0, '__skip__'))
  expect(r.state.players[0]!.occupationPlayed).toContain(id)
  expect(goodsOf(r).food).toBe(2)
})

it.each([
  ['the far column', [], [4]],
  ['a house reaching column 4', [1, 2, 3, 4].map(col => ({ row: 2, col })), [0, 1, 2, 3, 4]],
] as const)('plows only in %s', (_, rooms, columns) => {
  const session = start(5, 5, 3, [...rooms])
  let r = ok(session.performRoundEnd())
  for (let i = 0; i < 6 && !offersCard(r, id); i++) r = ok(session.resolveChoice(r.interaction.stateId === 'wait' ? r.interaction.playerIndex : 0, 'confirm'))
  r = ok(resolveNonSkipChoice(session, r))
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'farm-select') throw new Error('expected a plow selection')
  const { selectableTiles } = r.interaction.request.farm as { selectableTiles: Tile[] }
  expect([...new Set(selectableTiles.map(tile => tile.col))].sort()).toEqual(columns)
  r = ok(session.commitSelectionChoice(0, { tile: selectableTiles[0]! }))
  expect(goodsOf(r).food).toBe(1)
  expect(r.state.players[0]!.fields).toHaveLength(1)
  expect(r.state.players[0]!.occupationPlayed).toContain(id)
})

it.each([
  ['too little food', 6, 5, 1, [], false],
  ['no legal tile', 6, 5, 2, [{ row: 0, col: 1 }], false],
  ['the fourth round', 9, 5, 0, [], true],
] as const)('%s', (_, round, played, food, fields, kept) => {
  const session = start(round - 1, played, food, [], [...fields])
  let r = ok(session.performRoundEnd())
  for (let i = 0; i < 12 && r.interaction.stateId === 'wait' && (r.state.round < round || r.state.roundPhase !== 'work'); i++) {
    const { request, playerIndex } = r.interaction
    r = ok(session.resolveChoice(playerIndex, 'confirm', request.kind === 'feed' ? { selections: [] } : undefined))
  }
  expect(r.state.round).toBe(round)
  expect(r.state.players[0]!.occupationPlayed.includes(id)).toBe(kept)
})

it.each([[2, false], [3, true]])('counts the winter plow cost after its own fee with %i food', (food, plows) => {
  const session = start(5, 5, food)
  session.state.enableThroughTheSeasons = true
  session.state.throughTheSeasons = { startSeason: 'autumn', currentSeason: 'autumn' }
  let r = ok(session.performRoundEnd())
  for (let i = 0; i < 8 && r.interaction.stateId === 'wait' && !offersCard(r, id); i++) r = ok(session.resolveChoice(r.interaction.playerIndex, 'confirm'))
  expect(r.state.throughTheSeasons!.currentSeason).toBe('winter')
  expect(offersCard(r, id)).toBe(plows)
  expect(r.state.players[0]!.occupationPlayed.includes(id)).toBe(plows)
  if (!plows) return expect(goodsOf(r).food).toBe(2)
  r = ok(resolveNonSkipChoice(session, r))
  if (r.interaction.stateId !== 'wait' || r.interaction.request.kind !== 'farm-select') throw new Error('expected a plow selection')
  r = ok(session.commitSelectionChoice(0, { tile: (r.interaction.request.farm as { selectableTiles: Tile[] }).selectableTiles[0]! }))
  expect(goodsOf(r).food).toBe(0)
  expect(r.state.players[0]!.fields).toHaveLength(1)
})
