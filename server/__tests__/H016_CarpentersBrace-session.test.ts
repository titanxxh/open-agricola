import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H016_CarpentersBrace'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

it.each(['mixed', 'stone', 'hedge', 'forest'])('extension with %s', mode => {
  const session = mixedSession(12, (s, p) => {
    p.minorPlayed = [id]
    if (mode === 'hedge') p.occupationPlayed = ['A088_HedgeKeeper']
    p.resources.wood = Number(mode === 'mixed')
    s.actionSpaces.find(a => a.id === 'western-quarry')!.resources.stone = mode === 'stone' ? 2 : 1
    p.pastures = [{ id: 'p1', tiles: [{ row: 0, col: 1 }], animalType: null, animalCount: 0 }]
    p.fenceSegments = edges.map(edge => ({ edge, type: 'fence' }))
  })
  let r = session.takeAction(0, mode === 'forest' ? 'forest' : 'western-quarry')
  if (mode === 'forest') {
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    return
  }
  r = resolveNonSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  r = session.commitSelectionChoice(0, { edges: ['H-0-2', 'H-1-2', 'V-0-3'], palisadeEdges: [] })
  ok(r)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(7)
  expect(goodsOf(r)).toMatchObject({ wood: 0, stone: Number(mode === 'hedge') })
})
