import { afterEach, expect, it } from 'vitest'
import { sessionOptions } from './_helpers/card-regression-session'
import { accept, cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([5, 7, 4])('H015 expansion with %i wood', wood => {
  const id = 'H015_WebSaw'
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = [id]
    Object.assign(player.resources, { wood, reed: 1 })
  })
  let r = ok(s.takeAction(0, 'farm-expansion'))
  const combo = sessionOptions(r).find(o => o.sourceCard === id && !o.disabled)
  expect(!!combo, JSON.stringify(sessionOptions(r))).toBe(wood >= 5)
  if (!combo) return
  ok(s.resolveChoice(0, combo.value))
  expect(
    s.commitSelectionChoice(0, {
      rooms: [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
      ],
    }).ok,
  ).toBe(false)
  ok(s.commitSelectionChoice(0, { rooms: [{ row: 0, col: 0 }] }))
  expect(
    s.commitSelectionChoice(0, {
      stables: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ],
    }).ok,
  ).toBe(false)
  r = ok(s.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }] }))
  expect(r.state.players[0]!.resources).toMatchObject({ wood: wood - 5, reed: 0 })
  expect(r.state.players[0]!.rooms).toBe(3)
  expect(r.state.players[0]!.stableTiles).toHaveLength(1)
  if (wood === 7) {
    for (let i = 0; i < 3 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++)
      r = accept(s, r)
    r = ok(s.commitSelectionChoice(0, { stables: [{ row: 0, col: 2 }] }))
    expect(r.state.players[0]!.stableTiles).toHaveLength(2)
    expect(r.state.players[0]!.resources.wood).toBe(0)
  }
})

it('H015 a single remaining tile cannot be used twice', () => {
  const s = cardSession({ round: 5 }, player => {
    player.pastures = []

    player.minorPlayed = ['H015_WebSaw']
    player.fields = Array.from({ length: 12 }, (_, i) => ({ row: i % 3, col: 1 + Math.floor(i / 3), stacks: [] }))
    Object.assign(player.resources, { wood: 5, reed: 1 })
  })
  const r = ok(s.takeAction(0, 'farm-expansion'))
  expect(sessionOptions(r).some(o => o.sourceCard === 'H015_WebSaw' && !o.disabled)).toBe(false)
})
