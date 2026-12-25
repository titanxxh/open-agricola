import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H149_FoundingFather'

it.each(['other', 'self', 'all marked'])('traveling players %s', mode => {
  const owner = Number(mode !== 'self')
  const session = mixedSession(6, s => {
    const p = s.players[owner]!
    p.occupationPlayed = [id]
    p.cardStates[id] = { counters: { stable: mode === 'all marked' ? 4 : 0 } }
  }, 4)
  const r = ok(session.takeAction(0, 'traveling-players'))
  expect(r.state.players[owner]!.cardStates[id]!.counters!.stable).toBe(mode === 'other' ? 1 : mode === 'self' ? 0 : 4)
})

it.each(['marked', 'plain', 'forced'])('ordinary stable uses %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = 2
    p.cardStates[id] = { counters: { stable: mode === 'forced' ? 4 : 1 } }
  }, 4)
  ok(session.takeAction(0, 'farm-expansion'))
  let r = ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 0 }] }))
  if (mode !== 'forced') r = ok((mode === 'plain' ? resolveSkipChoice : resolveNonSkipChoice)(session, r))
  expect(r.state.players[0]!.cardStates[id]!.counters!.stable).toBe(mode === 'forced' ? 3 : Number(mode === 'plain'))
  expect(goodsOf(r).wood).toBe(0)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each(['passing', 'kept', 'none'])('one free marked stable for %s', mode => {
  const card = mode === 'passing' ? 'F008_WateringCan' : 'F059_BakedPotatoes'
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.minorHand = [card]
    p.cardStates[id] = { counters: { stable: mode === 'none' ? 0 : 2 } }
  }, 4)
  let r = ok(playMinor(session, card))
  if (mode !== 'none') {
    ok(resolveNonSkipChoice(session, r))
    expect(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }, { row: 0, col: 2 }] }).ok).toBe(false)
    r = ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] }))
  }
  expect(r.state.players[0]!.cardStates[id]!.counters!.stable).toBe(Number(mode !== 'none'))
  expect(r.state.players[0]!.stableTiles).toHaveLength(Number(mode !== 'none'))
  expect(goodsOf(r).wood).toBe(0)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
