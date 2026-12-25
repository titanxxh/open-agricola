import { cardSession, disposeCardSessions, ok, occupy } from './_helpers/single-card-session'
import { afterEach, expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { confirmTurns, flOptions } from './_helpers/classic-fl'

afterEach(disposeCardSessions)

const id = 'G150_Rogue'

it.each(['own', 'other', 'meeting-place', 'minor', 'used', 'previous', 'empty'])('occupied grant %s', mode => {
  const session = mixedSession(6, (s, p, q) => {
    p.occupationPlayed = [id]
    if (mode === 'minor') p.minorPlayed = ['G071_DualField']
    if (mode === 'used' || mode === 'previous') p.cardStates[id] = { extraData: { usedRound: mode === 'used' ? 6 : 5 } }
    const actor = mode === 'own' ? p : q
    const target = mode === 'meeting-place' ? mode : 'day-laborer'
    if (mode !== 'empty') s.actionSpaces.find(a => a.id === target)!.takenBy = [{ playerId: actor.id, workerId: '1' }]
  })
  const r = session.takeAction(0, mode === 'meeting-place' ? mode : 'day-laborer')
  const allowed = ['own', 'other', 'previous'].includes(mode)
  expect(r.ok, r.error).toBe(allowed || mode === 'empty')
  expect(readCardExtraData(r.state.players[0]!, id, 'usedRound') === 6).toBe(allowed || mode === 'used')
  if (mode === 'other') {
    confirmTurns(session, r)
    confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    expect(session.takeAction(0, 'grain-seeds').ok).toBe(false)
  }
})

it.each([0, 1])('pays once when a classic counted grant also applies %i', index => {
  const other = 'CWM016_Diplomat'
  const session = cardSession({ round: 14 }, (p, s) => {
    p.resources.food = 10
    p.occupationPlayed = [id, other]
    p.cardStates[other] = { counters: { uses: 1 } }
    occupy(s, 1, 'day-laborer')
  })
  const offer = ok(session.takeAction(0, 'day-laborer'))
  expect(flOptions(offer)).toHaveLength(2)
  const result = ok(session.resolveChoice(0, flOptions(offer)[index]!.value))
  const p = result.state.players[0]!
  expect(p.resources.food).toBe(12)
  expect(p.cardStates[other]?.counters?.uses).toBe(index)
  expect(readCardExtraData(p, id, 'usedRound') === 14).toBe(index === 1)
})

it.each([0, 1, 2])('charges just one of three overlapping permissions %i', index => {
  const diplomats = ['F129_Diplomat', 'CWM016_Diplomat']
  const session = cardSession({ round: 14 }, (p, s) => {
    p.occupationPlayed = [...diplomats, id]
    for (const card of diplomats) p.cardStates[card] = { counters: { uses: 1 } }
    occupy(s, 1, 'day-laborer')
  })
  const offer = ok(session.takeAction(0, 'day-laborer'))
  expect(flOptions(offer)).toHaveLength(3)
  const result = ok(session.resolveChoice(0, flOptions(offer)[index]!.value))
  const p = result.state.players[0]!
  expect(p.resources.food).toBe(2)
  const remaining = diplomats.reduce((n, card) => n + p.cardStates[card]!.counters!.uses!, 0)
  expect(remaining + Number(readCardExtraData(p, id, 'usedRound') !== 14)).toBe(2)
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
