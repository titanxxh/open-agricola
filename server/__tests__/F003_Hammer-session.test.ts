import { afterEach, expect, it } from 'vitest'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([0, 1, 6])('F003 Hammer with %i wood', wood => {
  const id = 'F003_Hammer'
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []

    const other = state.players[1]!
    player.minorHand = [id]
    player.resources.wood = wood
    other.resources.wood = 0
    other.fenceSegments = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'].map(edge => ({
      edge,
      type: 'fence',
      source: { kind: 'own', ownerPlayerId: other.id },
    }))
  })
  const r = ok(playMinor(s, id))
  expect(r.state.players[1]!.resources.wood).toBe(Number(wood > 0))
  expect(r.state.players[1]!.minorHand.includes(id)).toBe(wood > 0)
  expect(r.state.players[0]!.resources.wood).toBe(Math.max(0, wood - 1))
  const settled = wood === 6 ? ok(s.resolveChoice(0, '__skip__')) : r
  expect(settled.state.events.some(event => event.type === 'card.passed' && event.cardId === id)).toBe(wood > 0)
  expect(settled.state.events.some(event => event.type === 'card.played' && event.cardId === id)).toBe(false)
  if (wood === 6) expect(sessionOptions(r).map(o => o.value)).toContain('__skip__')
})
