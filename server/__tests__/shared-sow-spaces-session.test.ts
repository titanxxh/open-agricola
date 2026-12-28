import { expect, it } from 'vitest'
import type { FieldCrop } from '../../shared/contract/field-crops'
import { getFarmyardSpaceStates } from '../../shared/domain/farmyard-space-states'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { assertRejectedUnchanged } from './_helpers/session-assertions'
import { accept, field, goodsOf, ok, waiting } from './_helpers/single-card-session'

const noTill = 'M111_NoTillFarming'
const architect = 'H118_LandscapeArchitect'
const permaculturist = 'CWM040_Permaculturist'
const seaweed = 'C073_SeaweedFertilizer'
const scarecrow = 'H065_Scarecrow'
const farmCart = 'CFL001_FarmCart'

const start = (minorPlayed: string[], occupationPlayed: string[] = [], fields = [] as ReturnType<typeof field>[]) =>
  mixedSession(3, (state, player) => {
    revealSpace(state, 'grain-utilization')
    state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 3
    Object.assign(player, { minorPlayed, occupationPlayed, fields })
    Object.assign(player.resources, { wood: 4, grain: 4, vegetable: 4 })
  })
const openSow = (session: GameSession) => ok(session.takeAction(0, 'grain-utilization'))
const sow = (session: GameSession, crops: Record<string, FieldCrop>) => session.commitSelectionChoice(0, {
  crops: Object.entries(crops).map(([key, crop]) => ({ row: Number(key[0]), col: Number(key[2]), crop })),
})
const sowable = (response: SessionResponse) => {
  const { request } = waiting(response)
  if (request.kind !== 'farm-select' || request.farm.farmType !== 'sow') throw new Error(`Expected a sow selection, got ${request.kind}`)
  return request.farm.selectableFields
}
const planted = (response: SessionResponse) => getFarmyardSpaceStates(response.state.players[0]!)
  .map(({ spaceKey, sourceCardId, crop }) => [spaceKey, sourceCardId, crop!.kind, crop!.remaining])

it.each([
  { minors: [noTill], occupations: [architect], crops: ['grain', 'vegetable', 'wood'] },
  { minors: [], occupations: [permaculturist, architect], crops: ['grain', 'wood'] },
  { minors: [noTill], occupations: [permaculturist], crops: ['grain', 'vegetable'] },
])('offers each unused space once with every crop of $minors and $occupations', ({ minors, occupations, crops }) => {
  const spaces = sowable(openSow(start(minors, occupations)))
  expect(spaces.length).toBeGreaterThan(0)
  expect(new Set(spaces.map(({ tile }) => `${tile.row}-${tile.col}`)).size).toBe(spaces.length)
  for (const { allowedCrops } of spaces) expect([...allowedCrops].sort()).toEqual(crops)
})

it('plants every crop through the card that allows it and still counts as an unconditional Sow', () => {
  const session = start([noTill, seaweed], [architect])
  openSow(session)
  const response = ok(sow(session, { '0-1': 'wood', '0-2': 'grain', '0-3': 'vegetable' }))
  expect(planted(response)).toEqual([
    ['0-1', architect, 'wood', 3], ['0-2', noTill, 'grain', 3], ['0-3', noTill, 'vegetable', 2],
  ])
  expect(goodsOf(response)).toMatchObject({ wood: 3, grain: 4, vegetable: 3 })
})

it('keeps the number of spaces that each card allows', () => {
  const session = start([noTill], [architect])
  openSow(session)
  assertRejectedUnchanged(session, () => sow(session, { '0-1': 'wood', '0-2': 'wood', '0-3': 'wood', '0-4': 'wood' }))
  assertRejectedUnchanged(session, () => sow(session, { '0-1': 'grain', '0-2': 'grain', '0-3': 'vegetable' }))
  expect(planted(ok(sow(session, { '0-1': 'wood', '0-2': 'wood', '0-3': 'wood', '0-4': 'grain', '1-4': 'vegetable' })))).toHaveLength(5)
})

it('plants grain through Permaculturist once No-Till Farming is full', () => {
  const session = start([noTill], [permaculturist])
  openSow(session)
  expect(planted(ok(sow(session, { '0-1': 'vegetable', '0-2': 'grain', '0-3': 'grain' })))).toEqual([
    ['0-1', noTill, 'vegetable', 2], ['0-2', noTill, 'grain', 3], ['0-3', permaculturist, 'grain', 3],
  ])
})

it('keeps the unused spaces and the unconditional Sow reward out of a Sow for exactly one field', () => {
  const session = start([noTill, seaweed], [architect, 'A115_ChiefForester'], [field(0, 1)])
  const response = accept(session, ok(session.takeAction(0, 'forest')))
  expect(sowable(response)).toMatchObject([{ tile: { row: 0, col: 1 }, allowedCrops: ['grain', 'vegetable'] }])
  assertRejectedUnchanged(session, () => sow(session, { '0-2': 'wood' }))
  expect(goodsOf(ok(sow(session, { '0-1': 'grain' })))).toMatchObject({ wood: 7, grain: 3 })
})

it.each([[[scarecrow, farmCart]], [[farmCart, scarecrow]]])('sows the same field twice with %j', minors => {
  const session = start(minors, [], [field(0, 1)])
  openSow(session)
  const response = accept(session, ok(sow(session, { '0-1': 'grain' })))
  expect(response.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'grain', remaining: 6 }])
  expect(goodsOf(response)).toMatchObject({ wood: 3, grain: 2 })
})
