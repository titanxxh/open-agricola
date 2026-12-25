import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H076_Sawhorse'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

it.each([0, 1, 2, 3, 4])('counts %i earlier sets of four even after removal', batches => {
  const prior = mixedSession(6, (_, p) => { p.resources.wood = 4 })
  ok(prior.takeAction(0, 'fencing'))
  const done = ok(prior.commitSelectionChoice(0, { edges, palisadeEdges: [] }))
  const built = done.state.events.find(e => e.type === 'farm.fenceBuilt')!
  expect(built).toBeDefined()
  const session = mixedSession(9, (s, p, q) => {
    p.minorPlayed = [id]
    p.resources.wood = 4
    for (const player of [q, ...Array.from({ length: batches }, () => p)]) {
      const seq = s.nextEventSeq++
      s.events.push({ ...built, actorPlayerId: player.id, seq, id: String(seq) })
    }
  })
  ok(session.takeAction(0, 'fencing'))
  const r = ok(session.commitSelectionChoice(0, { edges, palisadeEdges: [] }))
  expect(goodsOf(r).wood).toBe([1, 1, 2, 1, 0][batches])
})

it.each([false, true])('only the next stable is free, used %s', used => {
  const session = mixedSession(6, (_, p) => {
    p.minorPlayed = [id]
    p.resources.wood = 4
    if (used) p.cardStates[id] = { flagged: true }
  })
  ok(session.takeAction(0, 'farm-expansion'))
  const r = ok(session.commitSelectionChoice(0, { stables: [{ row: 0, col: 1 }, { row: 0, col: 2 }] }))
  expect(goodsOf(r).wood).toBe(used ? 0 : 2)
  expect(r.state.players[0]!.cardStates[id]?.flagged).toBe(true)
})
