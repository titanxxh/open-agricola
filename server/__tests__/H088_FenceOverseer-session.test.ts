import { confirmTurns } from './_helpers/classic-fl'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { setWorkersAtHome } from '../../shared/domain/player'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { playMinor } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H088_FenceOverseer'

it.each(['new', 'old', 'short', 'shared', 'rebuilt'])('oversee %s', mode => {
  const sourceCard = 'H004_BuildingMaterial'
  const tile = { row: 0, col: 2 }
  const session = mixedSession(7, (_, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [sourceCard]
    if (mode === 'old' || mode === 'rebuilt') p.stableTiles = [tile]
    if (mode === 'short') p.supplyTokensConsumed = { fence: 12 }
    if (mode === 'shared') {
      p.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({ type: 'fence', edge }))
      p.pastures = [{ id: 'p', tiles: [{ row: 0, col: 1 }], animalCount: 0, animalType: null }]
      p.supplyTokensConsumed = { fence: 8 }
    }
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'seq', children: [
      ...(mode === 'rebuilt' ? [{ type: 'leaf' as const, sourceCard: 'F001_ChangingPlans', actionId: 'selection',
        actionContext: { selectionKind: 'farm-position', selectionEffect: 'F001_ChangingPlans-return', minSelections: 1, maxSelections: 1, selectableTiles: [tile] } }] : []),
      { type: 'leaf', actionId: 'stables', sourceCard, actionContext: { max: 1, exactCost: { wood: 0, max: 1 } } },
      { type: 'leaf', actionId: 'plow', sourceCard },
    ],
  }) } } })
  let r = playMinor(session, sourceCard)
  if (mode === 'rebuilt') {
    r = session.commitSelectionChoice(0, { positions: [tile] })
    ok(r)
    r = session.commitSelectionChoice(0, { tile: { row: 2, col: 3 } })
  }
  ok(r)
  r = session.commitSelectionChoice(0, { stables: [mode === 'old' ? { row: 1, col: 4 } : tile] })
  ok(r)
  expect(r.interaction.anytimeActions.some(a => a.id === id + '-fence')).toBe(mode !== 'short')
  if (mode === 'short') return
  r = session.takeAnytimeAction(0, id + '-fence')
  ok(r)
  const edges = ['H-0-2', 'H-1-2', 'V-0-3', ...(mode === 'shared' ? [] : ['V-0-2'])]
  r = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  expect(r.ok).toBe(mode !== 'old')
  if (mode !== 'old') {
    expect(goodsOf(r).food).toBe(9)
    expect(r.state.players[0]!.pastures.some(p => p.tiles.some(t => t.col === 2))).toBe(true)
    expect(r.interaction.anytimeActions.some(a => a.id === id + '-fence')).toBe(false)
  }
})

it('also fences a stable built earlier in the round before the occupation entered play', () => {
  const session = mixedSession(7, (s, p) => {
    p.occupationHand = [id]
    p.resources.wood = 2
    setWorkersAtHome(s, p, 3)
  })
  const tile = { row: 0, col: 2 }
  const start = session.takeAction(0, 'farm-expansion')
  ok(start)
  confirmTurns(session, session.commitSelectionChoice(0, { stables: [tile] }))
  confirmTurns(session, session.takeAction(1, 'day-laborer'))
  confirmTurns(session, playOccupation(session, id))
  const next = confirmTurns(session, session.takeAction(1, 'grain-seeds'))
  expect(next.state.players[0]!.occupationPlayed).toContain(id)
  expect(next.interaction.anytimeActions.map(a => a.id)).toContain(id + '-fence')
})
