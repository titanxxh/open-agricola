import { expect, it } from 'vitest'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { flOptions } from './_helpers/classic-fl'
import { goodsOf, offers, ok, playMinor, storedOn } from './_helpers/single-card-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F073_Bathroom'
const start = (stored: { grain?: number; vegetable?: number } = {}, supply = { grain: 2, vegetable: 1 }) => mixedSession(6, (s, p) => {
  revealSpace(s, 'grain-utilization')
  p.minorPlayed = [id]
  p.improvements = ['Major_Fireplace1']
  p.cardStates[id] = { counters: stored }
  p.fields = [1, 2, 3].map(col => ({ row: 0, col, stacks: [] }))
  Object.assign(p.resources, supply)
})
type Session = ReturnType<typeof start>
const sow = (session: Session, ...crops: { row: number; col: number; crop: 'grain' | 'vegetable' }[]) => {
  let r = ok(session.takeAction(0, 'grain-utilization'))
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = ok(resolveNonSkipChoice(session, r))
  return ok(session.commitSelectionChoice(0, { crops }))
}
const grain = (col: number) => ({ row: 0, col, crop: 'grain' as const })
const vegetable = (col: number) => ({ row: 0, col, crop: 'vegetable' as const })
const offersCrop = (r: ReturnType<typeof sow>) => r.interaction.stateId === 'wait' && r.interaction.sourceCard === id
  && offers(r).some(offer => offer.value === '__skip__')
const heights = (r: ReturnType<typeof sow>) => r.state.players[0]!.fields.map(field => field.stacks[0]?.remaining ?? 0)
const stored = (r: ReturnType<typeof sow>) => [storedOn(r, id, 'grain'), storedOn(r, id, 'vegetable')]

it('stores crops turned into food', () => {
  const session = start()
  const menu = ok(session.takeAnytimeAction(0, 'exchange'))
  const cooked = flOptions(menu).find(option => option.sourceCard === 'Major_Fireplace1' && !option.disabled)!
  const r = ok(session.resolveChoice(0, 'bulk:' + cooked.value.split(':')[1] + '=1'))
  expect(goodsOf(r)).toMatchObject({ grain: 2, vegetable: 0, food: 12 })
  expect(stored(r)).toEqual([0, 1])
})

it('stores baked grain', () => {
  const session = start()
  let r = ok(session.takeAction(0, 'grain-utilization'))
  const bake = offers(r).find(offer => offer.value.includes('bake'))
  if (bake) r = ok(session.resolveChoice(0, bake.value))
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice' && !offers(r).some(offer => offer.value === 'Major_Fireplace1')) {
    r = ok(session.resolveChoice(0, offers(r).at(-1)!.value))
  }
  r = ok(session.resolveChoice(0, 'bulk:Major_Fireplace1=2'))
  expect(goodsOf(r)).toMatchObject({ grain: 0, food: 14 })
  expect(stored(r)).toEqual([2, 0])
})

it('adds one crop in all to one of the newly sown fields with the same crop', () => {
  const session = start({ grain: 3, vegetable: 2 })
  let r = sow(session, grain(1), grain(2), vegetable(3))
  expect(offersCrop(r)).toBe(true)
  while (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = ok(resolveNonSkipChoice(session, r))
  r = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 2 }] }))
  expect(heights(r)).toEqual([3, 4, 2])
  expect(stored(r)).toEqual([2, 2])
})

it('can be declined', () => {
  const session = start({ grain: 1 })
  const r = ok(session.resolveChoice(0, (sow(session, grain(1)), '__skip__')))
  expect(heights(r)).toEqual([3, 0, 0])
  expect(stored(r)).toEqual([1, 0])
})

it.each([[{}, grain(1)], [{ vegetable: 1 }, grain(1)], [{ grain: 1 }, vegetable(1)]])('offers nothing with %j stored', (goods, crop) => {
  const session = start(goods)
  const r = sow(session, crop)
  expect(offersCrop(r)).toBe(false)
  expect(heights(r)[0]).toBe(crop.crop === 'grain' ? 3 : 2)
})

it.each([[1, true], [0, false]])('with %i Field tiles it can be played: %s', (fields, playable) => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.fields = Array.from({ length: fields }, () => ({ row: 0, col: 1, stacks: [] }))
  })
  if (playable) expect(playMinor(session, id).state.players[0]!.minorPlayed).toContain(id)
  else {
    const r = playMinor(session, id)
    expect(r.state.players[0]!.minorHand).toContain(id)
    expect(r.state.players[0]!.minorPlayed).not.toContain(id)
  }
})

it('adds to the crop sown under another crop', () => {
  const session = start({ grain: 1, vegetable: 1 })
  const player = session.state.players[0]!
  player.minorPlayed.push('CFL001_FarmCart')
  player.fields = [{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 3 }] }]
  let r = sow(session, vegetable(1))
  expect(offersCrop(r)).toBe(true)
  r = ok(resolveNonSkipChoice(session, r))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'selection') r = ok(session.commitSelectionChoice(0, { positions: [{ row: 0, col: 1 }] }))
  expect(r.state.players[0]!.fields[0]!.stacks).toEqual([{ kind: 'vegetable', remaining: 3 }, { kind: 'grain', remaining: 3 }])
  expect(stored(r)).toEqual([1, 0])
})

it('adds to the pile sown under another crop on a card that is a field', () => {
  const card = 'E070_CropRotationField'
  const session = start({ grain: 1 })
  const player = session.state.players[0]!
  player.minorPlayed.push('CFL001_FarmCart', card)
  player.fields = []
  player.cardStates[card] = { extraData: { cardFieldStacks: [{ crop: 'vegetable', remaining: 2 }] } }
  let r = sow(session, { row: -1, col: 5070, crop: 'grain' })
  expect(offersCrop(r)).toBe(true)
  r = ok(resolveNonSkipChoice(session, r))
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'selection') r = ok(session.commitSelectionChoice(0, { positions: [{ row: -1, col: 5070 }] }))
  expect(getLogicalFields(r.state.players[0]!)[0]!.stacks).toEqual([{ kind: 'grain', remaining: 4 }, { kind: 'vegetable', remaining: 2 }])
  expect(stored(r)).toEqual([0, 0])
})
