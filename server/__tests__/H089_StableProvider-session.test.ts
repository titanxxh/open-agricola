import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H089_StableProvider'

it.each(['last stable', 'none', 'large', 'grain'])('one-space pastures with %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    p.stableTiles = Array.from({ length: mode === 'none' ? 4 : 3 }, (_, i) => ({ row: 0, col: i + 1 }))
    p.pastures = [[1], [2], [3, 4]].slice(mode === 'large' ? 2 : 0).map(cols => ({
      id: 'p' + cols[0], tiles: cols.map(col => ({ row: 1, col })), animalType: null, animalCount: 0,
    }))
  })
  let r = playOccupation(session, id)
  if (mode === 'last stable') {
    r = resolveNonSkipChoice(session, r)
    ok(r)
    expect(session.commitSelectionChoice(0, { stables: [{ row: 1, col: 1 }, { row: 1, col: 2 }] }).ok).toBe(false)
    r = session.commitSelectionChoice(0, { stables: [{ row: 1, col: 1 }] })
  }
  if (mode === 'grain') for (let i = 0; i < 2; i++) {
    if (r.interaction.stateId !== 'wait') throw Error('missing choice')
    r = session.resolveChoice(0, r.interaction.request.options![1]!.value)
  }
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r).grain).toBe(mode === 'large' ? 0 : mode === 'last stable' ? 1 : 2)
  expect(r.state.players[0]!.stableTiles).toHaveLength(['none', 'last stable'].includes(mode) ? 4 : 3)
})
