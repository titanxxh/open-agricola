import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { sessionOptions } from './_helpers/card-regression-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'F072_TuileriesGarden'

it.each(['only grain', 'decline sow', 'absent'])('farmland with existing crops: %s', mode => {
  const session = mixedSession(3, (_, p) => {
    if (mode !== 'absent') p.minorPlayed = [id, 'G071_DualField']
    p.resources.vegetable = 2
    p.resources.grain = 1
    p.fields = [{ row: 0, col: 2, stacks: [] }]
  })
  expect(session.takeAction(0, 'farmland').ok).toBe(true)
  let r = session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } })
  if (mode === 'absent') {
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    return
  }
  r = session.resolveChoice(0, sessionOptions(r).find(o => o.labelKey === 'resources.grain')!.value)
  expect(goodsOf(r).grain).toBe(2)
  if (mode === 'decline sow') {
    expect(resolveSkipChoice(session, r).state.players[0]!.resources.grain).toBe(2)
    return
  }
  r = resolveNonSkipChoice(session, r)
  ok(r)
  const tile = { row: 0, col: 2 }
  const first = { ...tile, crop: 'grain' as const }
  expect(session.commitSelectionChoice(0, { crops: [{ ...tile, crop: 'vegetable' }] }).ok).toBe(false)
  expect(session.commitSelectionChoice(0, { crops: [first, { ...first, col: 3 }] }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { crops: [first] })
  ok(r)
  expect(goodsOf(r)).toMatchObject({ grain: 1, vegetable: 2 })
})
