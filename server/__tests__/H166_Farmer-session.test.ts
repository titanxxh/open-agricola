import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { ok } from './_helpers/single-card-session'

const id = 'H166_Farmer'

it.each(['first', 'later', 'short first', 'short later'])('requires three segments %s', mode => {
  const used = mode.endsWith('later')
  const split = mode.startsWith('short')
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = 6
    if (used) p.cardStates[id] = { flagged: true }
    if (split) {
      p.fenceSegments = ['H-0-1', 'H-1-1', 'H-0-2', 'H-1-2', 'V-0-1', 'V-0-3'].map(edge => ({ type: 'fence', edge }))
      p.pastures = [{ id: 'pen', animalType: null, animalCount: 0, tiles: [1, 2].map(col => ({ row: 0, col })) }]
    }
  })
  ok(session.takeAction(0, 'fencing'))
  const edges = split ? ['V-0-2'] : ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']
  const r = ok(session.commitSelectionChoice(0, { edges, palisadeEdges: [] }))
  const p = r.state.players[0]!
  expect(p.resources).toMatchObject({ boar: Number(mode === 'first'), cattle: Number(mode === 'later') })
  expect(!!p.cardStates[id]?.flagged).toBe(used || !split)
})
