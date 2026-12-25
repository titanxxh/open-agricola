import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok, goodsOf } from './_helpers/single-card-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { getOwnOrdinaryFenceReserveCount } from '../../shared/domain/supply-tokens'

const id = 'H024_ImpossibleCrate'

it.each([11, 12, 14])('play in round %i reserves twelve only if the target exists', round => {
  const session = mixedSession(round, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 2
  })
  const r = ok(playMinor(session, id))
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(session.withCtx(() => getOwnOrdinaryFenceReserveCount(r.state.players[0]!))).toBe(round === 11 ? 3 : 15)
  expect(r.state.players[0]!.cardStates[id]?.extraData?.targetRound).toBe(round === 11 ? 14 : undefined)
})

it('cannot be played with only eleven fences left', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = 2
    p.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({ edge, type: 'fence' }))
  })
  expect(playMinor(session, id).state.players[0]!.minorPlayed).not.toContain(id)
})

it.each([0, 4])('releases before testing the immediate action with %i wood', wood => {
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    p.cardStates[id] = { counters: { fences: 12 }, extraData: { targetRound: 7 } }
    p.resources.wood = wood
    for (const actor of s.players) markAllWorkersUsed(s, actor)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.request.kind === 'farm-select') return session.commitSelectionChoice(0, {
      edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'], palisadeEdges: [],
    })
  } })
  expect(r.state.players[0]!.cardStates[id]?.counters?.fences).toBe(0)
  expect(goodsOf(r).wood).toBe(0)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(wood)
})
