import { afterEach, expect, it } from 'vitest'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('F020 %s has space for second field', has => {
  const id = 'F020_IronPlow'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = [id]
    player.resources.grain = 1
    if (!has)
      player.fields = Array.from({ length: 12 }, (_, n) => ({ row: n % 3, col: 1 + Math.floor(n / 3), stacks: [] }))
  })
  const r = ok(s.takeAction(0, 'farmland'))
  const option = sessionOptions(r).find(o => o.sourceCard === id || o.labelKey === 'cards.' + id + '.name')
  expect(!!option).toBe(has)
  if (has) {
    ok(s.resolveChoice(0, option!.value))
    ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 2 } }))
    const after = ok(s.commitSelectionChoice(0, { tile: { row: 0, col: 3 } }))
    expect(after.state.players[0]!.fields.length).toBe(2)
    expect(accept(s, after).interaction).toMatchObject({ request: { farm: { farmType: 'sow' } } })
  }
})
