import { expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { mixedSession } from './_helpers/classic-mixed-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { offers, ok, playMinor, waiting } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'G003_Paddocks'
const outline = (top: number, left: number, bottom: number, right: number) => [
  ...Array.from({ length: right - left }, (_, i) => [`H-${top}-${left + i}`, `H-${bottom}-${left + i}`]).flat(),
  ...Array.from({ length: bottom - top }, (_, i) => [`V-${top + i}-${left}`, `V-${top + i}-${right}`]).flat(),
]
const tilesOf = (top: number, left: number, bottom: number, right: number) =>
  Array.from({ length: (bottom - top) * (right - left) }, (_, i) => ({ row: top + Math.floor(i / (right - left)), col: left + i % (right - left) }))
type Box = [number, number, number, number]
const start = (boxes: Box[], configure?: (player: PlayerState) => void) => mixedSession(5, (_, p) => {
  p.minorHand = [id]
  p.resources.wood = 0
  p.fenceSegments = [...new Set(boxes.flatMap(box => outline(...box)))].map(edge => ({ edge, type: 'fence' }))
  p.pastures = boxes.map((box, i) => ({ id: `pasture-${i + 1}`, tiles: tilesOf(...box), animalType: null, animalCount: 0 }))
  configure?.(p)
})
const begin = (session: ReturnType<typeof start>) => {
  let r: SessionResponse = playMinor(session, id)
  while (waiting(r).request.kind === 'choice') r = ok(session.resolveChoice(0, offers(r).find(offer => offer.value !== '__skip__')!.value))
  return r
}
const sizes = (r: SessionResponse) => r.state.players[0]!.pastures.map(pasture => pasture.tiles.length).sort()

it('divides an existing pasture with up to four free fences', () => {
  const session = start([[0, 1, 2, 5]])
  begin(session)
  const r = ok(session.commitSelectionChoice(0, { edges: ['V-0-2', 'V-1-2'] }))
  expect(sizes(r)).toEqual([2, 6])
  expect(r.state.players[0]!.resources.wood).toBe(0)
  expect(r.state.players[1]!.minorHand).toContain(id)
})

it.each([
  ['more than four fences', ['V-0-2', 'V-1-2', 'V-0-3', 'V-1-3', 'V-0-4', 'V-1-4']],
  ['fences outside the pasture', ['H-3-1', 'V-2-1', 'V-2-2']],
])('rejects %s', (_, edges) => {
  const session = start([[0, 1, 2, 5]])
  begin(session)
  expect(session.commitSelectionChoice(0, { edges }).ok).toBe(false)
})

it('keeps all fences within the one pasture that was chosen', () => {
  const session = start([[0, 1, 1, 3], [0, 3, 1, 5]])
  const r = begin(session)
  if (waiting(r).request.kind === 'selection') ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }))
  expect(session.commitSelectionChoice(0, { edges: ['V-0-2', 'V-0-4'] }).ok).toBe(false)
  expect(sizes(ok(session.commitSelectionChoice(0, { edges: ['V-0-2'] })))).toEqual([1, 1, 2])
})

const withEelFarm = (available: number) => start([[0, 1, 2, 3], [0, 3, 1, 4]], player => {
  player.minorPlayed = ['G012_EelFarm']
  player.farmyardSpaceStates = ['0-4', '1-3'].map(spaceKey => ({
    spaceKey, sourceCardId: 'G012_EelFarm', kind: 'blocked-farmyard-space', blocksPlacement: true, pastureBorder: true,
  }))
  player.fenceSegments = player.fenceSegments.filter(({ edge }) => edge !== 'V-0-4' && edge !== 'V-1-3')
  player.supplyTokensConsumed = { fence: 15 - player.fenceSegments.length - available }
})

it('offers no division when the last fence could only cover a natural border', () => {
  const response = playMinor(withEelFarm(1), id)
  expect(response.state.players[1]!.minorHand).toContain(id)
  expect(response.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it('allows only the divider, excluding natural borders of either pasture', () => {
  const session = withEelFarm(3)
  begin(session)
  const divider = ['V-0-2', 'V-1-2']
  for (const edges of [['V-0-4'], [...divider, 'V-0-4'], [...divider, 'V-1-3']]) {
    const rejected = assertRejectedUnchanged(session, () => session.commitSelectionChoice(0, { edges }))
    expect(rejected.error).toBe('PASTURE_BOUNDS_NOT_MET')
  }
  expect(sizes(ok(session.commitSelectionChoice(0, { edges: divider })))).toEqual([1, 2, 2])
})

it.each([[[]], [[[0, 4, 1, 5]] as Box[]]])('offers no fences with pastures %j', boxes => {
  const r = playMinor(start(boxes), id)
  expect(r.state.players[1]!.minorHand).toContain(id)
  expect(sizes(r)).toEqual(boxes.map(() => 1))
})
