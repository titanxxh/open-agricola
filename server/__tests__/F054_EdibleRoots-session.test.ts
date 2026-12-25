import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { goodsOf } from './_helpers/single-card-session'

const id = 'F054_EdibleRoots'

it.each(['empty', 'dual', 'remaining', 'also normal'])('last harvest %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, 'G071_DualField']
    if (mode !== 'empty') p.cardStates.G071_DualField = { extraData: { cardFieldStacks: [
      { crop: 'grain', remaining: mode === 'remaining' ? 2 : 1 }, { crop: 'vegetable', remaining: 1 },
    ] } }
    if (mode === 'also normal') p.fields = [{ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 1 }] }]
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(goodsOf(r).food).toBe(mode === 'dual' ? 7 : mode === 'also normal' ? 8 : 6)
})

it('leaves one slot in place for Grain Thief', () => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, 'G071_DualField']
    p.occupationPlayed = ['E112_GrainThief']
    p.cardStates.G071_DualField = { extraData: { cardFieldStacks: [
      { crop: 'vegetable', remaining: 1 }, { crop: 'grain', remaining: 1 },
    ] } }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session, { onChoice: i => {
    if (i.request.kind !== 'selection') return resolveNonSkipChoice(session, session.getState())
    const tile = getLogicalFields(session.state.players[0]!)[0]!.slots[1]!.tile
    return session.commitSelectionChoice(0, { positions: [tile] })
  } })
  expect(goodsOf(r)).toMatchObject({ food: 6, grain: 1, vegetable: 1 })
  expect(getLogicalFields(r.state.players[0]!)[0]!.stacks).toHaveLength(1)
})

it.each([1, 2])('checks a pasture field with %i grain before it disappears', remaining => {
  const love = 'B072_LoveforAgriculture'
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, love]
    p.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [] }))
    p.pastures = [{ id: 'pen', tiles: [{ row: 2, col: 2 }], animalType: null, animalCount: 0 }]
    p.cardStates[love] = { extraData: { farmyardFields: [
      { row: 2, col: 2, stacks: [{ kind: 'grain', remaining }] },
    ] } }
    for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = autoAdvanceRoundEnd(session)
  expect(getLogicalFields(r.state.players[0]!)).toHaveLength(remaining === 1 ? 3 : 4)
  expect(goodsOf(r)).toMatchObject({ grain: 1, food: remaining === 1 ? 7 : 6 })
})
