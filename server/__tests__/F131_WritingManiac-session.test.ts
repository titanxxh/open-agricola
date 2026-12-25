import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, restoreSession } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf, offers, ok } from './_helpers/single-card-session'
import { filterSerializedStateForPlayer } from '../../shared/projections/serialized-state'
import { serializeSessionSnapshot } from '../../shared/session/serialization'

const id = 'F131_WritingManiac'
const hand = ['A116_WoodCutter', 'B121_Geologist', 'A086_AnimalTamer', 'A088_HedgeKeeper', 'A092_AdoptiveParents']
const start = (round: number, cards = hand, food = 10) => mixedSession(round, (_, p) => {
  p.occupationHand = [id, ...cards]
  p.resources.food = food
}, 3)
const placeAll = (session: ReturnType<typeof start>) => {
  let r = ok(playOccupation(session, id))
  const seen: string[][] = []
  while (offers(r).some(offer => hand.includes(offer.value))) {
    seen.push(offers(r).map(offer => offer.value))
    r = ok(session.resolveChoice(0, offers(r)[0]!.value))
  }
  return { r, seen }
}

it('places a chosen Occupation for each of the four rounds', () => {
  const { r, seen } = placeAll(start(2))
  expect(seen.map(options => options.length)).toEqual([5, 4, 3, 2])
  expect(r.state.players[0]!.occupationHand).toEqual(['A092_AdoptiveParents'])
  expect(r.state.players[0]!.cardStates[id]!.counters!.cards).toBe(4)
})

it.each([[6, hand, 3], [11, hand, 0], [3, hand.slice(0, 2), 2]])('in round %i with %j places %i', (round, cards, count) => {
  const { r } = placeAll(start(round, cards))
  expect(r.state.players[0]!.occupationHand).toHaveLength(cards.length - count)
  expect(r.state.players[0]!.cardStates[id]?.counters?.cards ?? 0).toBe(count)
})

it.each([[true, 10], [false, 10], [false, 1]])('at the start of the round it is played for two food or returned (played %s, food %i)', (played, food) => {
  const session = mixedSession(4, (_, p) => {
    p.occupationPlayed = [id]
    p.occupationHand = [hand[1]!]
    p.resources.food = 4 + food
    p.cardStates[id] = { counters: { cards: 1 }, privateData: { placed: { 5: hand[0] } } }
  }, 3)
  const restored = restoreSession(session)
  expect(JSON.stringify(filterSerializedStateForPlayer(serializeSessionSnapshot(restored.state, restored).frame, [restored.state.players[1]!.id]))).not.toContain(hand[0])
  let asked = 0
  const r = endRound(restored, interaction => {
    if (interaction.request.options!.some(option => option.value === '__skip__')) asked++
    const options = interaction.request.options!
    return restored.resolveChoice(0, (played ? options.find(option => option.value !== '__skip__') : options.find(option => option.value === '__skip__'))!.value)
  })
  const p = r.state.players[0]!
  expect(asked).toBe(food >= 2 ? 1 : 0)
  expect(p.occupationPlayed.includes(hand[0]!)).toBe(played)
  expect(p.occupationHand).toEqual(played ? [hand[1]] : [hand[1], hand[0]])
  expect(goodsOf(r).food).toBe(food - (played ? 2 : 0))
  expect(p.cardStates[id]!.counters!.cards).toBe(0)
})
