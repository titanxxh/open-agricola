import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { offersCard, ok } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'H026_FishingEquipment'
const minor = 'F024_KitchenTable'

it.each([[1, 'major'], [2, 'minor'], [3, undefined]] as const)('taking %i food offers %s', (food, type) => {
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    p.minorHand = [minor]
    p.resources.clay = 2
    s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = food
  })
  let r = ok(session.takeAction(0, 'fishing'))
  expect(offersCard(r, id)).toBe(!!type)
  if (!type) return expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  r = ok(resolveNonSkipChoice(session, r))
  const values = flOptions(r).filter(o => !o.disabled).map(o => o.value)
  const wanted = type === 'major' ? 'Major_Fireplace1' : minor
  if (values.length) {
    expect(values).toContain(wanted)
    expect(values).not.toContain(type === 'major' ? minor : 'Major_Fireplace1')
    r = ok(session.resolveChoice(0, wanted))
  }
  const p = r.state.players[0]!
  expect([...p.improvements, ...p.minorPlayed]).toContain(wanted)
})

it('ignores food from other spaces and opponents', () => {
  const session = mixedSession(6, (s, _p, q) => {
    q.minorPlayed = [id]
    q.resources.clay = 2
    s.actionSpaces.find(a => a.id === 'fishing')!.resources.food = 1
  })
  expect(ok(session.takeAction(0, 'fishing')).interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
