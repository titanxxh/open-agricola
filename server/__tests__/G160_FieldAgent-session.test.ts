import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G160_FieldAgent'

it.each(['no seed', 'seed', 'short', 'skip'])('plow then pay with %s', mode => {
  const session = mixedSession(2, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.food = mode === 'short' ? 1 : 2
    p.resources.grain = Number(mode === 'seed')
  })
  expect(session.takeAction(0, 'farmland').ok).toBe(true)
  let r = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
  if (mode === 'skip') r = resolveSkipChoice(session, r)
  if (mode === 'seed' || mode === 'no seed') {
    r = resolveNonSkipChoice(session, r)
    expect(sessionOptions(r)).toHaveLength(mode === 'seed' ? 3 : 2)
    r = session.resolveChoice(0, sessionOptions(r).find(o => o.effectPreview?.resourcesGained?.vegetable)!.value)
  }
  ok(r)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r)).toMatchObject({
    food: mode === 'short' ? 1 : mode === 'skip' ? 2 : 0,
    vegetable: Number(mode === 'seed' || mode === 'no seed'),
  })
})

it('can sow the grain supplied by Seed Pellets after paying both food', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.minorPlayed = ['A065_SeedPellets']
    p.fields = [0, 1, 2].map(col => ({ row: 0, col, stacks: [] }))
    p.resources.food = 2
  })
  ok(session.takeAction(0, 'farmland'))
  const pay = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
  const menu = ok(resolveNonSkipChoice(session, pay))
  const options = sessionOptions(menu)
  expect(options).toHaveLength(3)
  const sow = ok(session.resolveChoice(0, options[2]!.value))
  expect(goodsOf(sow)).toMatchObject({ food: 0, grain: 1 })
  const r = ok(session.commitSelectionChoice(0, { crops: [{ row: 0, col: 3, crop: 'grain' }] }))
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 0 })
  expect(r.state.players[0]!.fields.find(f => f.col === 3)?.stacks).toEqual([{ kind: 'grain', remaining: 3 }])
})
