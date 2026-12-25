import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { getAdjacentBoardActionSpaceIds } from '../../shared/cards/helpers/round-action-topology'
import { flOptions } from './_helpers/classic-fl'
import { ok, goodsOf } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'

const id = 'F019_GroundPickaxePlow'

it.each(['twice', 'once', 'one wood', 'used', 'empty'])('pays one wood per adjacent space %s', mode => {
  const wood = mode === 'empty' ? 0 : mode === 'one wood' ? 1 : 2
  const session = mixedSession(6, (s, p) => {
    p.minorPlayed = [id]
    if (mode === 'used') p.cardStates[id] = { flagged: true }
    p.resources.wood = wood
    for (const space of s.actionSpaces) space.resources.wood = 0
  })
  const near = getAdjacentBoardActionSpaceIds(session.state, 'farmland')
  expect(near.length).toBeGreaterThanOrEqual(2)
  ok(session.takeAction(0, 'farmland'))
  let r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 0 } }))
  const n = mode === 'twice' ? 2 : mode === 'used' || mode === 'empty' ? 0 : 1
  for (let i = 1; i <= n; i++) {
    r = ok(resolveTriggerIfPresent(session, r, id))
    expect(flOptions(r).filter(o => o.value !== '__skip__')).toHaveLength(near.length + 1 - i)
    ok(resolveNonSkipChoice(session, r))
    r = ok(session.commitSelectionChoice(0, { tile: { row: 0, col: i } }))
  }
  if (mode === 'once') r = ok(resolveSkipChoice(session, r))
  expect(goodsOf(r).wood).toBe(wood - n)
  expect(r.state.players[0]!.fields).toHaveLength(1 + n)
  expect(r.state.actionSpaces.filter(a => near.includes(a.id) && a.resources.wood === 1)).toHaveLength(n)
  expect(!!r.state.players[0]!.cardStates[id]?.flagged).toBe(n > 0 || mode === 'used')
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
