import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'G024_MoorPond'

it.each(['old field', 'card field', 'skip', 'no seed', 'short'])('sow restricted after plowing %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.minorPlayed = ['G071_DualField']
    p.occupationPlayed = ['A116_WoodCutter', 'A100_Curator', 'A098_StableArchitect'].slice(0, mode === 'short' ? 2 : 3)
    p.fields = [{ row: 0, col: 1, stacks: [] }]
    p.resources.grain = p.resources.vegetable = Number(mode !== 'no seed')
  })
  let r = playMinor(session, id)
  if (mode === 'short') { expect(r.state.players[0]!.minorHand).toContain(id); return }
  if (mode === 'skip') { expect(resolveSkipChoice(session, r).state.players[0]!.fields).toHaveLength(1); return }
  r = resolveNonSkipChoice(session, r)
  ok(r)
  r = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
  expect(r.state.players[0]!.fields).toHaveLength(2)
  if (mode === 'no seed') { expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } }); return }
  r = resolveNonSkipChoice(session, r)
  ok(r)
  const wrong = mode === 'old field' ? { row: 0, col: 1 } : { row: -1, col: 7071 }
  expect(session.commitSelectionChoice(0, { crops: [{ ...wrong, crop: 'grain' }] }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 2, crop: 'vegetable' }] })
  ok(r)
  expect(r.state.players[0]!.fields[1]!.stacks[0]?.kind).toBe('vegetable')
})
