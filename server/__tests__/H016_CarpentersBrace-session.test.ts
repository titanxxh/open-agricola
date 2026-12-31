import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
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
  const accept = sessionOptions(r).find(option => option.value !== '__skip__')
  expect(accept?.descriptionPreview).toMatchObject({
    effectPreview: {
      kind: 'fencePlan',
      woodDiscounts: expect.arrayContaining([
        { from: { stone: 1 }, wood: 2, max: 8 },
        { from: { stone: 1 }, wood: 1, max: 1 },
        ...(mode === 'hedge' ? [{ wood: 3 }] : []),
      ]),
    },
  })
  r = resolveNonSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  r = session.commitSelectionChoice(0, { edges: ['H-0-2', 'H-1-2', 'V-0-3'], palisadeEdges: [] })
  ok(r)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(7)
  expect(goodsOf(r)).toMatchObject({ wood: 0, stone: Number(mode === 'hedge') })
})

it('lists a discard discount separately from the stone trades and still requires the discard', () => {
  const school = 'F082_VillageSchool'
  const session = mixedSession(12, (state, player) => {
    player.minorPlayed = [id, school]
    player.occupationHand = ['A119_FirewoodCollector']
    player.resources.wood = 1
    state.actionSpaces.find(space => space.id === 'western-quarry')!.resources.stone = 1
  })
  const offer = session.takeAction(0, 'western-quarry')
  const accept = sessionOptions(offer).find(option => option.value !== '__skip__')
  expect(accept?.descriptionPreview).toMatchObject({
    effectPreview: {
      kind: 'fencePlan',
      woodDiscounts: expect.arrayContaining([{ optionalSource: school, wood: 1 }]),
    },
  })
  resolveNonSkipChoice(session, offer)
  const payment = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  ok(payment)
  expect(payment.interaction).toMatchObject({ stateId: 'wait', sourceCard: school })
  expect(goodsOf(payment)).toMatchObject({ stone: 0, wood: 0 })
})
