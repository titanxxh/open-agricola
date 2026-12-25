import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'G141_CropRotator'

const dual = 'G071_DualField'

it('harvests both slots on play and offers one different crop per emptied kind on any field', () => {
  const session = mixedSession(4, (_, p) => {
    p.occupationHand = [id]
    p.minorPlayed = [dual]
    p.cardStates[dual] = { extraData: { cardFieldStacks: [
      { crop: 'grain', remaining: 1 }, { crop: 'vegetable', remaining: 1 },
    ] } }
    p.resources.vegetable = 1
    p.fields = [1, 2].map(col => ({ row: 0, col, stacks: [] }))
  }, 3)
  let r = ok(resolveNonSkipChoice(session, playOccupation(session, id)))
  expect(goodsOf(r)).toMatchObject({ grain: 1, vegetable: 2 })
  ok(resolveNonSkipChoice(session, r))
  const grain = { row: 0, col: 2, crop: 'grain' as const }
  const veg = { row: 0, col: 1, crop: 'vegetable' as const }
  expect(session.commitSelectionChoice(0, { crops: [grain] }).ok).toBe(false)
  expect(session.commitSelectionChoice(0, { crops: [veg, { ...veg, col: 2 }] }).ok).toBe(false)
  r = ok(session.commitSelectionChoice(0, { crops: [veg] }))
  ok(resolveNonSkipChoice(session, r))
  expect(session.commitSelectionChoice(0, { crops: [{ ...veg, col: 2 }] }).ok).toBe(false)
  r = ok(session.commitSelectionChoice(0, { crops: [grain] }))
  expect(r.state.players[0]!.fields.map(f => f.stacks)).toEqual([
    [{ kind: 'vegetable', remaining: 2 }], [{ kind: 'grain', remaining: 3 }],
  ])
  expect(goodsOf(r)).toMatchObject({ grain: 0, vegetable: 1 })
})

it.each(['decline harvest', 'decline sow', 'partial', 'no seed'])('does not force a rotation for %s', mode => {
  const session = mixedSession(4, (_, p) => {
    p.occupationHand = [id]
    p.fields = [
      { row: 0, col: 1, stacks: [{ kind: 'grain', remaining: mode === 'partial' ? 2 : 1 }] },
      { row: 0, col: 2, stacks: [] },
    ]
    p.resources.vegetable = mode === 'no seed' ? 0 : 1
  }, 3)
  let r = playOccupation(session, id)
  r = ok(mode === 'decline harvest' ? resolveSkipChoice(session, r) : resolveNonSkipChoice(session, r))
  if (mode === 'decline sow') r = ok(resolveSkipChoice(session, r))
  expect(goodsOf(r).grain).toBe(mode === 'decline harvest' ? 0 : 1)
  expect(r.interaction.request.kind).not.toBe('choice')
  expect(r.state.players[0]!.fields[1]!.stacks).toEqual([])
})

it.each([1, 2])('rotates only the last crop in the normal harvest with %i remaining', remaining => {
  const session = mixedSession(4, (_, p, other) => {
    p.occupationPlayed = [id]
    p.resources.grain = 1
    p.fields = [{ row: 0, col: 2, stacks: [{ kind: 'vegetable', remaining }] }]
    other.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }]
  }, 3)
  let offered = 0
  const r = endRound(session, i => {
    if (i.request.kind !== 'choice') return
    offered++
    expect(i.playerIndex).toBe(0)
    return session.resolveChoice(0, i.request.options.find(o => o.value !== '__skip__')!.value)
  })
  expect(offered).toBe(remaining === 1 ? 1 : 0)
  expect(r.state.players[0]!.fields[0]!.stacks).toEqual(remaining === 1
    ? [{ kind: 'grain', remaining: 3 }] : [{ kind: 'vegetable', remaining: 1 }])
})
