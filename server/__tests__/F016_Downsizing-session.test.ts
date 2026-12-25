import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, ok } from './_helpers/single-card-session'
import { flOptions } from './_helpers/classic-fl'

const id = 'F016_Downsizing'

const added = { row: 1, col: 1 }
const four = ['H-1-1', 'H-2-1', 'V-1-1', 'V-1-2']
const eight = ['H-1-1', 'H-2-1', 'H-1-2', 'H-2-2', 'H-1-3', 'H-2-3', 'V-1-1', 'V-1-4']

const setup = (wood: number, mode = 'built') => mixedSession(6, (_, p) => {
  p.minorPlayed = [id]
  p.resources.wood = wood
  if (mode !== 'initial') p.roomTiles.push(added)
  if (mode === 'two') p.roomTiles.push({ row: 2, col: 1 })
  p.rooms = p.roomTiles.length
  if (mode === 'clay') p.houseType = 'clay'
  if (mode === 'used') p.cardStates[id] = { flagged: true }
})

it.each([[0, four], [1, eight]] as const)('encloses the vacated room and pays only %i wood', (wood, edges) => {
  const session = setup(wood)
  let r = ok(session.takeAction(0, 'fencing'))
  if (r.interaction.request.kind === 'choice') r = ok(session.resolveChoice(0, flOptions(r)[0]!.value))
  expect(r.state.players[0]!.roomTiles).not.toContainEqual(added)
  if (!wood) expect(session.commitSelectionChoice(0, { edges: eight, palisadeEdges: [] }).ok).toBe(false)
  r = ok(session.commitSelectionChoice(0, { edges: [...edges], palisadeEdges: [] }))
  expect(r.state.players[0]!.fenceSegments).toHaveLength(edges.length)
  expect(r.state.players[0]!.cardStates[id]?.flagged).toBe(true)
  expect(goodsOf(r).wood).toBe(0)
})

it.each(['initial', 'clay', 'used'])('does not offer a room trade for %s', mode => {
  const session = setup(0, mode)
  expect(session.takeAction(0, 'fencing').ok).toBe(false)
})

it('lets the player choose between built rooms and rejects the starting rooms', () => {
  const session = setup(0, 'two')
  let r = ok(session.takeAction(0, 'fencing'))
  if (r.interaction.request.kind === 'choice') r = ok(session.resolveChoice(0, flOptions(r)[0]!.value))
  expect(r.interaction.request.selection?.selectablePositions).toEqual([added, { row: 2, col: 1 }])
  expect(session.commitSelectionChoice(0, { positions: [{ row: 1, col: 0 }] }).ok).toBe(false)
  ok(session.commitSelectionChoice(0, { positions: [added] }))
  r = ok(session.commitSelectionChoice(0, { edges: four, palisadeEdges: [] }))
  expect(r.state.players[0]!.rooms).toBe(3)
})

it('keeps the ordinary paid build available', () => {
  const session = setup(4)
  let r = ok(session.takeAction(0, 'fencing'))
  const normal = flOptions(r).find(o => o.sourceCard !== id)!
  ok(session.resolveChoice(0, normal.value))
  r = ok(session.commitSelectionChoice(0, { edges: ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2'], palisadeEdges: [] }))
  expect(r.state.players[0]!.rooms).toBe(3)
  expect(goodsOf(r).wood).toBe(0)
})
