import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { ok } from './_helpers/single-card-session'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const id = 'F166_CattleDealer'

it.each(['new', 'split', 'short', 'no reed', 'skip'])('newly enclosed pasture %s', mode => {
  const width = mode === 'short' ? 2 : 3
  const row = (i: number) => Array.from({ length: width }, (_, n) => 'H-' + i + '-' + (n + 1))
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = 12
    p.resources.reed = Number(mode !== 'no reed')
    if (mode === 'split') {
      p.fenceSegments = [...row(0), ...row(2), 'V-0-1', 'V-0-4', 'V-1-1', 'V-1-4'].map(edge => ({ type: 'fence', edge }))
      p.pastures = [{ id: 'pen', animalType: null, animalCount: 0,
        tiles: [0, 1].flatMap(row => [1, 2, 3].map(col => ({ row, col }))) }]
    }
  })
  ok(session.takeAction(0, 'fencing'))
  const edges = mode === 'split' ? row(1) : [...row(0), ...row(1), 'V-0-1', 'V-0-' + (width + 1)]
  let r = ok(session.commitSelectionChoice(0, { edges, palisadeEdges: [] }))
  if (mode === 'new') r = ok(resolveNonSkipChoice(session, r))
  if (mode === 'skip') r = ok(resolveSkipChoice(session, r))
  expect(r.state.players[0]!.pastures).toHaveLength(mode === 'split' ? 2 : 1)
  expect(r.state.players[0]!.resources).toMatchObject({ cattle: mode === 'new' ? 2 : 0, reed: Number(mode !== 'no reed' && mode !== 'new') })
  if (mode !== 'new') expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
