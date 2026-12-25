import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F138_LemonTrader'

it.each(['both', 'empty', 'last round'])('shared conversion quota %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    if (mode !== 'empty') p.resources.grain = p.resources.vegetable = 2
    if (mode === 'last round') p.cardStates[id] = { extraData: { usage: { round: 5, used: 2 } } }
  })
  let r = session.takeAction(0, 'farmland')
  const available = () => r.interaction.anytimeActions.some(a => a.id === id + '-trade')
  expect(available()).toBe(mode !== 'empty')
  if (mode === 'empty') return
  for (const index of [0, 1]) {
    r = session.takeAnytimeAction(0, id + '-trade')
    ok(r)
    expect(sessionOptions(r)).toHaveLength(10)
    r = session.resolveChoice(0, sessionOptions(r)[index]!.value)
    ok(r)
    expect(available()).toBe(index === 0)
  }
  expect(goodsOf(r)).toMatchObject({ grain: 1, vegetable: 1, wood: 2, clay: 1 })
  expect(r.state.events.filter(e => e.type === 'resource.exchanged' && e.exchangeSource === id)).toHaveLength(2)
  expect(session.takeAnytimeAction(0, id + '-trade').ok).toBe(false)
})
