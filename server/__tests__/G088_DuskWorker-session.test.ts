import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'G088_DuskWorker'

it.each(['none', 'concave', 'short'])('fencing after plow %s', mode => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    if (mode === 'none') return
    p.pastures = [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 1 }].map((tile, i) => ({ id: String(i), tiles: [tile], animalCount: 0, animalType: null }))
    p.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-2', 'H-2-1', 'V-0-1', 'V-1-1', 'V-1-2', 'V-0-3', 'V-0-2', 'H-1-1'].map(edge => ({ edge, type: 'fence' }))
    if (mode === 'short') p.supplyTokensConsumed = { fence: 4 }
  })
  let r = playOccupation(session, id)
  if (mode !== 'concave') {
    expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
    return
  }
  r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(session.commitSelectionChoice(0, { tile: { row: 1, col: 2 } }).ok).toBe(false)
  r = session.commitSelectionChoice(0, { tile: { row: 2, col: 3 } })
  ok(r)
  r = session.commitSelectionChoice(0, { edges: ['H-2-2', 'V-1-3'], palisadeEdges: [] })
  ok(r)
  expect(r.state.players[0]!.pastures).toHaveLength(4)
})
