import { expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { playOccupation } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { endRound, goodsOf, playMinor, settle } from './_helpers/single-card-session'

const id = 'H056_MinimumWage'
const start = (food: number, { round = 5, owned = true, configure = (_s: GameState, _p: PlayerState) => {} } = {}) => mixedSession(round, (s, p) => {
  if (owned) p.minorPlayed = [id]
  p.resources.food = food
  configure(s, p)
})
const twoOccupations = (_s: GameState, p: PlayerState) => {
  p.occupationPlayed = ['A116_WoodCutter']
  p.occupationHand = ['B121_Geologist', 'C116_WoodCollector']
}

it('gives a food as soon as a payment empties the supply', () => {
  const session = start(1, { configure: twoOccupations })
  expect(goodsOf(settle(session, playOccupation(session, 'B121_Geologist'))).food).toBe(1)
})

it.each([[2, true, 1], [1, false, 0]])('gives nothing when %i food are paid from and owned is %s', (food, owned, left) => {
  const session = start(food, { owned, configure: twoOccupations })
  expect(goodsOf(settle(session, playOccupation(session, 'B121_Geologist'))).food).toBe(left)
})

it('gives it only once per round and again in the next round', () => {
  const session = start(1, { configure: (s, p) => {
    twoOccupations(s, p)
    p.cardStates[id] = { extraData: { paidRound: 5 } }
  } })
  const r = settle(session, playOccupation(session, 'B121_Geologist'))
  expect(goodsOf(r).food).toBe(0)
  expect(goodsOf(endRound(session)).food).toBe(1)
})

it('gives a food when the card is played with an empty supply', () => {
  const session = start(0, { owned: false, configure: (_s, p) => { p.minorHand = [id] } })
  expect(goodsOf(settle(session, playMinor(session, id))).food).toBe(1)
})

it('gives a food after feeding used the last food, and one more at the start of the next round', () => {
  expect(goodsOf(endRound(start(4, { round: 4 }))).food).toBe(1)
  expect(goodsOf(endRound(start(5, { round: 4 }))).food).toBe(1)
  expect(goodsOf(endRound(start(6, { round: 4 }))).food).toBe(2)
})

it('gives a food when a card fee takes the last food', () => {
  const session = start(2, { configure: (_s, p) => { p.occupationHand = ['H129_FreedomFighter'] } })
  expect(goodsOf(settle(session, playOccupation(session, 'H129_FreedomFighter'))).food).toBe(1)
})

it('gives the food of the new round when a purchase before that round empties the supply', () => {
  const session = start(2, { round: 3, configure: (_s, p) => {
    p.minorPlayed = [id, 'B070_NewPurchase']
    p.cardStates[id] = { extraData: { paidRound: 3 } }
  } })
  const r = endRound(session, ({ playerIndex, request }) =>
    session.resolveChoice(playerIndex, request.options!.find(option => option.value !== '__skip__')!.value))
  expect(r.state.round).toBe(4)
  expect(goodsOf(r)).toMatchObject({ food: 1, grain: 1 })
})

it('gives nothing more when a purchase empties the supply again after the wage of the new round', () => {
  const cards = [id, 'D048_CivicFacade', 'B070_NewPurchase']
  const session = start(0, { round: 3, configure: (_s, p) => {
    p.minorPlayed = cards
    p.minorHand = ['A039_Chapel']
    p.occupationHand = ['B121_Geologist', 'C116_WoodCollector']
    p.cardStates[id] = { extraData: { paidRound: 3 } }
  } })
  const r = endRound(session, ({ playerIndex, request }) => {
    const values = request.options!.map(option => option.value)
    return session.resolveChoice(playerIndex, cards.find(card => values.includes(card)) ?? values.find(value => value === '__pass__') ?? values[0]!)
  })
  expect(r.state.round).toBe(4)
  expect(goodsOf(r)).toMatchObject({ food: 0, grain: 1 })
})
