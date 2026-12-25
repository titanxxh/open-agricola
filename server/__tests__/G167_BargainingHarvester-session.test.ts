import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { goodsOf } from './_helpers/single-card-session'

const id = 'G167_BargainingHarvester'

it.each([0, 1, 2, 3, 4])('harvest %i goods including card wood', count => {
  const session = mixedSession(4, (s, p) => {
    p.occupationPlayed = [id]
    if (count) p.fields.push({ row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 2 }] })
    if (count > 1) p.fields.push({ row: 0, col: 3, stacks: [{ kind: 'vegetable', remaining: 2 }] })
    if (count > 2) {
      p.minorPlayed = ['D075_WoodField']
      p.cardStates.D075_WoodField = { extraData: { cardFieldStacks: [{ crop: 'wood', remaining: 2 }, null] } }
    }
    if (count === 4) {
      p.fields.push({ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 2 }] })
      p.minorHand = ['E025_BumperCrop']
    } else for (const q of s.players) markAllWorkersUsed(s, q)
  })
  let r = count === 4 ? playMinor(session, 'E025_BumperCrop') : autoAdvanceRoundEnd(session)
  if (count === 4) {
    expect(sessionOptions(r)).toHaveLength(3)
    r = resolveNonSkipChoice(session, r)
  }
  expect(goodsOf(r)).toMatchObject({
    food: count === 4 ? 10 : count === 1 ? 7 : 6,
    sheep: Number(count === 2 || count === 4), boar: Number(count === 3), wood: Number(count >= 3),
  })
})
