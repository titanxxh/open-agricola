import { expect, it } from 'vitest'
import { deriveVirtualTileCol, getLogicalFields, mutateLogicalFields } from '../../shared/cards/helpers/card-field'
import type { Field } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, goodsOf } from './_helpers/single-card-session'

const id = 'H141_HarvestHelper'
const card = 'E070_CropRotationField'
const field = (col: number, remaining: number, kind: 'grain' | 'vegetable' = 'grain'): Field => ({ row: 0, col, stacks: [{ kind, remaining }] })
const run = ({ round = 4, owned = true, theirs = [field(1, 3), field(2, 3, 'vegetable'), field(3, 1)], cardGrain = 0, pick = '__skip__' }) => {
  const session = mixedSession(round, (s, p, q) => {
    if (owned) p.occupationPlayed = [id]
    p.fields = [field(1, 3)]
    q.fields = theirs
    if (cardGrain) {
      q.minorPlayed = [card]
      mutateLogicalFields(s, q).place({ row: -1, col: deriveVirtualTileCol(card, 0) }, 'grain', cardGrain)
    }
    for (const player of s.players) Object.assign(player.resources, { food: 10, grain: 0 })
  }, 3)
  const asked: string[][] = []
  const r = endRound(session, ({ playerIndex, request }) => {
    const options = request.options!.map(option => option.value)
    asked.push(options)
    expect(playerIndex).toBe(0)
    return session.resolveChoice(0, options.find(option => option.endsWith(pick))!)
  })
  return { r, asked: asked.map(options => options.map(option => option.split('/').at(-1))) }
}
const left = (r: SessionResponse, seat: number) => getLogicalFields(r.state.players[seat]!).map(({ stacks }) => stacks.map(stack => stack.remaining).join())

it('moves a grain from another player after the field phase and pays that player two food', () => {
  const { r, asked } = run({ pick: 'farmyard:0:1' })
  expect(asked).toEqual([['farmyard:0:1', '__skip__']])
  expect([left(r, 0), left(r, 1)]).toEqual([['2'], ['1', '2', '']])
  expect([goodsOf(r).grain, goodsOf(r, 1).grain, goodsOf(r, 1).food, goodsOf(r, 2).food]).toEqual([2, 2, 8, 6])
})

it('can take the grain from a card that counts as a field', () => {
  const { r } = run({ theirs: [], cardGrain: 3, pick: `card:${card}` })
  expect(left(r, 1)).toEqual(['1'])
  expect([goodsOf(r).grain, goodsOf(r, 1).food]).toEqual([2, 8])
})

it.each([
  ['declined', {}, 1], ['no grain left', { theirs: [field(1, 1), field(2, 3, 'vegetable')] }, 0],
  ['no harvest', { round: 5 }, 0], ['not owned', { owned: false }, 0],
])('moves nothing: %s', (_, setup, prompts) => {
  const { r, asked } = run(setup)
  expect(asked).toHaveLength(prompts)
  expect(goodsOf(r, 1).food).toBe('round' in setup ? 10 : 6)
})

it('lets the owner of a Crop Rotation Field sow again after its last grain is taken', () => {
  const session = mixedSession(4, (s, p, q) => {
    p.occupationPlayed = [id]
    q.fields = []
    q.minorPlayed = [card]
    mutateLogicalFields(s, q).place({ row: -1, col: deriveVirtualTileCol(card, 0) }, 'grain', 2)
    for (const player of s.players) Object.assign(player.resources, { food: 10, grain: 0, vegetable: 0 })
    q.resources.vegetable = 1
  }, 3)
  const seats: number[] = []
  const r = endRound(session, ({ playerIndex, request }) => {
    seats.push(playerIndex)
    return session.resolveChoice(playerIndex, request.options!.find(option => option.value !== '__skip__')!.value)
  })
  expect(seats).toEqual([0, 1])
  expect(getLogicalFields(r.state.players[1]!).map(({ stacks }) => stacks)).toMatchObject([[{ kind: 'vegetable', remaining: 2 }]])
  expect(goodsOf(r, 1)).toMatchObject({ vegetable: 0, food: 8 })
})
