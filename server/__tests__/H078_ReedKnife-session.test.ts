import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, offers, ok, scheduled } from './_helpers/single-card-session'

const id = 'H078_ReedKnife'

it.each(['room', 'discard', 'one', 'late', 'last'])('reed schedule %s', mode => {
  const round = mode === 'last' ? 14 : mode === 'late' ? 13 : 6
  const session = mixedSession(round, (_, p) => {
    p.minorPlayed = [id]
    p.resources.wood = 5
    p.resources.reed = 2
  })
  if (mode === 'room') {
    const x = session.takeAction(0, 'farm-expansion')
    expect(resolveNonSkipChoice(session, x).ok).toBe(true)
  }
  else {
    expect(session.takeAction(0, 'farmland').ok).toBe(true)
    expect(session.takeAnytimeAction(0, 'discard-goods').ok).toBe(true)
  }
  const r = session.commitSelectionChoice(0, mode === 'room' ? { rooms: [{ row: 0, col: 0 }] }
    : { resourceCounts: { reed: mode === 'one' ? 1 : 2 } })
  ok(r)
  expect(goodsOf(r).reed).toBe(Number(mode === 'one'))
  const schedule = r.state.futureMeeples.filter(e => e.cardId === id).map(e => [e.round, e.resources])
  expect(schedule).toEqual(mode === 'one' || mode === 'last' ? [] : mode === 'late' ? [[14, { food: 1 }]] :
    [[7, { food: 1 }], [8, { food: 1 }], [9, { reed: 1 }]])
})

it.each(['reed', 'clay'] as const)('uses the actual %s payment in a Dockworker exchange', paid => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.occupationPlayed = ['H125_Dockworker']
    p.resources[paid] = 2
  })
  const menu = ok(session.takeAnytimeAction(0, 'exchange'))
  const recipe = offers(menu).find(option => option.paid?.[paid] === 2 && option.gained?.wood === 1)
  expect(recipe).toBeDefined()
  const result = ok(session.resolveChoice(0, 'bulk:' + recipe!.value.split(':')[1] + '=1'))
  expect(goodsOf(result)).toMatchObject({ [paid]: 0, wood: 1 })
  expect(scheduled(result, id)).toEqual(paid === 'reed' ? [[7, { food: 1 }], [8, { food: 1 }], [9, { reed: 1 }]] : [])
})
