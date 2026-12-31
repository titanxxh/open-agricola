import { expect, it } from 'vitest'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G016_ImportedTimber'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

it.each([1, 4, 5, 9, 14])('completed rounds before round %i', round => {
  const session = mixedSession(round, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 1 + Math.max(0, 5 - round)
  })
  const offered = playMinor(session, id)
  const accept = sessionOptions(offered).find(option => option.value !== '__skip__')
  expect(accept?.descriptionPreview).toMatchObject({
    effectPreview: { kind: 'fencePlan', freeFences: round - 1 },
  })
  const r = resolveNonSkipChoice(session, offered)
  expect(r.interaction).toMatchObject({ request: { kind: 'farm-select' } })
  const done = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  ok(done)
  expect(goodsOf(done).wood).toBe(0)
  expect(done.state.players[0]!.fenceSegments).toHaveLength(4)
})

it.each([[2, 2], [3, 1], [4, 0]])('offers no fences in round %i when %i wood is one too few', (round, wood) => {
  const session = mixedSession(round, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 1 + wood
  })
  const r = playMinor(session, id)
  ok(r)
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(goodsOf(r).wood).toBe(wood)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('reserves layout-dependent discounts for the chosen edges', () => {
  const session = mixedSession(2, (_, player) => {
    player.minorHand = [id]
    player.resources.wood = 4
  })
  session.withCtx(() => requireActiveCardRegistry('fence preview').registerListener({
    id: 'test-fence-preview', actions: ['fence'], phases: ['computeCosts'], fenceCostVariesBy: 'count',
    handler: ({ params }) => ({ costs: { wood: Array.isArray(params?.newFenceEdges) ? -1 : -3 } }),
  }))
  const offered = playMinor(session, id)
  const accept = sessionOptions(offered).find(option => option.value !== '__skip__')
  expect(accept?.descriptionPreview).toMatchObject({
    effectPreview: { kind: 'fencePlan', freeFences: 1 },
  })
  resolveNonSkipChoice(session, offered)
  const result = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  ok(result)
  expect(goodsOf(result).wood).toBe(1)
})

it('ordinary fence action still costs four wood', () => {
  const session = mixedSession(14, (_, p) => { p.minorPlayed = [id]; p.resources.wood = 4 })
  expect(session.takeAction(0, 'fencing').ok).toBe(true)
  expect(session.commitSelectionChoice(0, { edges, palisadeEdges: [] }).state.players[0]!.resources.wood).toBe(0)
})
