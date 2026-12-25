import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { ok } from './_helpers/single-card-session'

const id = 'F001_ChangingPlans'

it.each([0, 1, 2])('can plow %i fields after returning stables', available => {
  const tiles = [{ row: 0, col: 1 }, { row: 0, col: 2 }]
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.stableTiles = tiles
    p.pastures = [{ id: 'p', tiles, animalType: null, animalCount: 0 }]
    for (let row = 0; row < 3; row++) for (let col = row ? 1 : 0; col < 5; col++) {
      if (row === 0 && (col === 1 || col === 2) || row === 2 && col > 4 - available) continue
      p.fields.push({ row, col, stacks: [] })
    }
  })
  let r = playMinor(session, id)
  if (available === 0) { expect(r.state.players[0]!.minorHand).toContain(id); return }
  expect(r.interaction).toMatchObject({ request: { selection: { maxSelections: available } } })
  if (available === 1) expect(session.commitSelectionChoice(0, { positions: tiles }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { positions: tiles.slice(0, available) })
  for (let i = 0; i < available; i++) {
    ok(r)
    r = session.commitSelectionChoice(0, { tile: { row: 2, col: 4 - i } })
  }
  ok(r)
  expect(r.state.players[0]!.fields).toHaveLength(11)
  expect(r.state.players[0]!.stableTiles).toHaveLength(2 - available)
  expect(r.state.players[1]!.minorHand).toContain(id)
})
