import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'G087_PastureLover'

it.each([
  [1, 4, 2, false], [2, 3, 2, true], [3, 4, 0, true], [4, 3, 1, true], [4, 2, 1, false], [5, 3, 0, true],
  [4, 6, 2, true, 2], [4, 5, 2, false, 2],
] as const)('with %i pastures can pay %i wood and %i reed: %s', (count, wood, reed, allowed, rooms = 1) => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.pastures = Array.from({ length: count }, (_, col) => ({
      id: String(col), animalType: null, animalCount: 0, tiles: [{ row: 0, col }],
    }))
    Object.assign(p.resources, { wood, reed })
  })
  let r = ok(session.takeAction(0, 'farm-expansion'))
  const build = r.interaction.request.options?.find(o => o.labelKey === 'actions.construct.name')
  if (build) ok(session.resolveChoice(0, build.value))
  r = session.commitSelectionChoice(0, { rooms: [{ row: 1, col: 1 }, { row: 2, col: 1 }].slice(0, rooms) })
  expect(r.ok && r.state.players[0]!.rooms === rooms + 2).toBe(allowed)
  if (allowed) expect(goodsOf(r)).toMatchObject({ wood: 0, reed: 0 })
})
