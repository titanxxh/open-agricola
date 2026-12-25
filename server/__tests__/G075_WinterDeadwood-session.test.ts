import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { flOptions } from './_helpers/classic-fl'
import { bonusPointsOn, goodsOf, ok } from './_helpers/single-card-session'

const id = 'G075_WinterDeadwood'

it.each(['buy', 'pass', 'no wood'])('must choose one outcome %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.resources.wood = Number(mode !== 'no wood')
  }, 3)
  let r = ok(playMinor(session, id))
  if (mode !== 'no wood') {
    const options = flOptions(r)
    expect(options).toHaveLength(2)
    expect(options.some(o => o.value === '__skip__')).toBe(false)
    r = ok(session.resolveChoice(0, options[Number(mode === 'pass')]!.value))
  }
  expect(goodsOf(r).wood).toBe(mode === 'buy' ? 0 : mode === 'pass' ? 2 : 1)
  expect(bonusPointsOn(r, id)).toBe(Number(mode === 'buy'))
  expect(r.state.players[0]!.minorPlayed.includes(id)).toBe(mode === 'buy')
  expect(r.state.players[1]!.minorHand.includes(id)).toBe(mode !== 'buy')
  expect(r.state.events.some(e => e.type === 'card.passed' && e.cardId === id)).toBe(mode !== 'buy')
})
