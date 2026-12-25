import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { playMinor } from './_helpers/card-regression-session'

const id = 'G034_CarrotHarvest'

it.each(['single', 'paired', 'private', 'three'])('counts one harvest %s', mode => {
  const session = mixedSession(4, (s, p) => {
    p.minorPlayed = [id, 'B068_Beanfield']
    p.minorHand = ['E025_BumperCrop']
    p.cardStates.B068_Beanfield = { extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] } }
    if (mode !== 'single') p.fields = [{ row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 2 }] }]
    if (mode === 'three') p.fields.push({ row: 0, col: 2, stacks: [{ kind: 'vegetable', remaining: 1 }] })
    if (mode === 'private') for (const col of [2, 3]) p.fields.push({ row: 0, col, stacks: [{ kind: 'grain', remaining: 2 }] })
    else for (const q of s.players) markAllWorkersUsed(s, q)
  })
  const r = mode === 'private' ? playMinor(session, 'E025_BumperCrop') : autoAdvanceRoundEnd(session)
  const p = r.state.players[0]!
  expect(p.resources.vegetable).toBe(mode === 'single' ? 1 : mode === 'three' ? 3 : 2)
  expect(p.cardStates[id]?.counters?.bonusVp ?? 0).toBe(Number(mode !== 'single'))
})
