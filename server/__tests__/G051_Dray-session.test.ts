import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { sessionOptions } from './_helpers/card-regression-session'

const id = 'G051_Dray'

it.each(['wood', 'wood and food', 'only food', 'fishing'])('counts everything at %s', mode => {
  const space = mode === 'fishing' ? 'fishing' : 'forest'
  const session = mixedSession(7, (s, p) => {
    p.minorPlayed = [id]
    s.actionSpaces.find(a => a.id === space)!.resources = mode === 'wood' ? { wood: 1 }
      : mode === 'wood and food' ? { wood: 1, food: 1 } : { food: 1 }
  })
  let r = ok(session.takeAction(0, space))
  if (mode === 'wood' || mode === 'only food') {
    expect(sessionOptions(r)).toHaveLength(4)
    const stone = sessionOptions(r).find(o => o.effectPreview?.resourcesGained?.stone)
    r = ok(session.resolveChoice(0, stone!.value))
  }
  expect(goodsOf(r)).toMatchObject({ stone: Number(mode === 'wood' || mode === 'only food'), food: mode === 'only food' ? 12 : 11 })
})
