import { expect, it } from 'vitest'
import { getLogicalFields } from '../../shared/cards/helpers/card-field'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import type { Field } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { mixedSession } from './_helpers/classic-mixed-session'
import { anytime, anytimeIds, endRound, goodsOf, offers, ok, playMinor, waiting } from './_helpers/single-card-session'
import type { SessionResponse } from '../game/authoritative-session'

const id = 'G079_Meteorite'
const SPEND = `${id}-spend`
const empty = (row: number, col: number): Field => ({ row, col, stacks: [] })
const start = (fields: Field[], played: string[] = [], round = 4) => mixedSession(round, (_, p) => {
  p.minorHand = [id]
  p.minorPlayed = played
  p.fields = fields
  p.resources.stone = 0
})
const land = (session: ReturnType<typeof start>, position: { row: number; col: number }) => {
  const r = playMinor(session, id)
  expect(waiting(r).request.kind).toBe('selection')
  return ok(session.commitSelectionChoice(0, { positions: [position] }))
}
const stacks = (r: SessionResponse) => getLogicalFields(r.state.players[0]!).map(field => field.stacks.map(({ kind, remaining }) => [kind, remaining]))
const harvest = (session: ReturnType<typeof start>) =>
  endRound(session, ({ playerIndex }) => session.resolveChoice(playerIndex, '__skip__'))

it('keeps the stone in the field through a harvest and scores it', () => {
  const session = start([empty(0, 1), empty(0, 2), { row: 0, col: 3, stacks: [{ kind: 'grain', remaining: 3 }] }])
  expect(stacks(land(session, { row: 0, col: 2 }))).toEqual([[], [['stone', 1]], [['grain', 3]]])
  const r = harvest(session)
  expect(stacks(r)).toEqual([[], [['stone', 1]], [['grain', 2]]])
  expect(goodsOf(r).stone).toBe(0)
  expect(bonusScore(r, id)).toBe(1)
})

it('gives the stone back at any time, which empties the field and loses the point', () => {
  const session = start([empty(0, 1)])
  expect(anytimeIds(land(session, { row: 0, col: 1 }))).toContain(SPEND)
  const r = anytime(session, SPEND)
  expect(goodsOf(r).stone).toBe(1)
  expect(stacks(r)).toEqual([[]])
  expect(anytimeIds(r)).not.toContain(SPEND)
  expect(bonusScore(r, id)).toBe(0)
})

it('can land on a card that counts as a field without stopping its other stack', () => {
  const session = start([], ['E080_RockGarden'])
  const r = playMinor(session, id)
  const [position] = waiting(r).request.selection!.selectablePositions!
  ok(session.commitSelectionChoice(0, { positions: [{ row: position!.row, col: position!.col }] }))
  const after = harvest(session)
  expect(stacks(after)).toEqual([[['stone', 1]]])
})

it('cannot be played without an empty field', () => {
  const r = playMinor(start([{ row: 0, col: 1, stacks: [{ kind: 'grain', remaining: 1 }] }]), id)
  expect(r.state.players[0]!.minorHand).toContain(id)
  expect(offers(r).find(offer => offer.value === id)).toBeUndefined()
})

const birdTrap = 'CFL029_BirdTrap'
const harvestWithBirdTrap = (session: ReturnType<typeof start>, field: string) =>
  endRound(session, ({ playerIndex, request, sourceCard }) => session.resolveChoice(playerIndex,
    sourceCard === birdTrap ? (request.options!.find(option => option.value === field) ?? request.options!.find(option => option.value !== '__skip__')!).value : '__skip__'))

it('keeps the stone when another card harvests one more Good from that field', () => {
  const session = start([empty(0, 1), { row: 0, col: 2, stacks: [{ kind: 'grain', remaining: 3 }] }], [birdTrap])
  land(session, { row: 0, col: 1 })
  const [field] = getLogicalFields(session.state.players[0]!)
  const r = harvestWithBirdTrap(session, field!.id)
  expect(readCardExtraData(session.state.players[0]!, birdTrap, 'selectedHarvestField')).toBeUndefined()
  expect(stacks(r)).toEqual([[['stone', 1]], [['grain', 2]]])
  expect(goodsOf(r).stone).toBe(0)
  expect(bonusScore(r, id)).toBe(1)
})

it.each([[3, 4, true], [1, 2, false]])('with %i stone in each other pile Bird Trap adds to another extra harvest only while other Goods are left', (pile, gained, offered) => {
  const garden = 'E080_RockGarden'
  const trap = 'H041_BirdTrap'
  const session = mixedSession(4, (_, p) => {
    p.minorPlayed = [garden, trap, id]
    p.fields = []
    p.resources.stone = 0
    p.cardStates[garden] = { extraData: { cardFieldStacks: [{ crop: 'stone', remaining: pile }, { crop: 'stone', remaining: pile }, { crop: 'stone', remaining: 1 }] } }
    p.cardStates[id] = { extraData: { landed: { fieldId: `card:${garden}`, slot: 2 } } }
    const [slot] = getLogicalFields(p)[0]!.slots
    p.cardStates.D072_StableManure = { extraData: { selectedRound: 4, selectedPositions: [`${slot!.tile.row}-${slot!.tile.col}`] } }
  })
  let trapped = false
  const r = endRound(session, ({ playerIndex, request, sourceCard }) => {
    trapped ||= sourceCard === trap
    return session.resolveChoice(playerIndex, request.options!.find(option => option.value !== '__skip__')!.value)
  })
  expect(trapped).toBe(offered)
  expect(goodsOf(r).stone).toBe(gained)
  expect(bonusScore(r, id)).toBe(1)
})

it.each([
  [undefined, 4, 2],
  [birdTrap, 3, 3],
])('takes only the other Goods from its card field with %s', (trap, left, gained) => {
  const garden = 'E080_RockGarden'
  const session = start([], [garden, ...(trap ? [trap] : [])])
  const played = playMinor(session, id)
  const [position] = waiting(played).request.selection!.selectablePositions!
  ok(session.commitSelectionChoice(0, { positions: [{ row: position!.row, col: position!.col }] }))
  const { extraData } = session.state.players[0]!.cardStates[garden]!
  const slots = extraData!.cardFieldStacks as unknown[]
  extraData!.cardFieldStacks = [{ crop: 'stone', remaining: 3 }, { crop: 'stone', remaining: 3 }, slots[2]]
  const r = harvestWithBirdTrap(session, `card:${garden}`)
  const remaining = stacks(r)[0]!.map(([, amount]) => Number(amount))
  expect(remaining.at(-1)).toBe(1)
  expect(remaining.reduce((sum, amount) => sum + amount, 0)).toBe(left + 1)
  expect(goodsOf(r).stone).toBe(gained)
  expect(bonusScore(r, id)).toBe(1)
})
