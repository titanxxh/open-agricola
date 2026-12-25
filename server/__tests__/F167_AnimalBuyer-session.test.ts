import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, goodsOf } from './_helpers/single-card-session'

const CARD_ID = 'F167_AnimalBuyer'
afterEach(disposeCardSessions)

describe('F167 Animal Buyer', () => {
  const harvest = (food: number, paid?: number, round = 4) => {
    const session = cardSession({ players: 4, round }, player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.food = food
    })
    let prices: number[] = []
    const response = endRound(session, interaction => {
      prices = interaction.request.options!.flatMap(option => option.effectPreview?.resourcesPaid?.food ?? [])
      const option = interaction.request.options!.find(entry => paid ? entry.effectPreview?.resourcesPaid?.food === paid : entry.value === '__skip__')
      return session.resolveChoice(0, option!.value)
    })
    const { sheep, boar, cattle, food: left } = goodsOf(response)
    return { prices: prices.toSorted((left, right) => left - right), sheep, boar, cattle, food: left }
  }

  it('positive: after the field phase one boar and one cattle cost seven food', () => {
    expect(harvest(12, 7)).toEqual({ prices: [2, 3, 4, 4, 5, 6, 6, 7, 8], sheep: 0, boar: 1, cattle: 1, food: 1 })
  })

  it('positive: one sheep costs two food', () => {
    expect(harvest(6, 2)).toMatchObject({ sheep: 1, food: 0 })
  })

  it('negative: only affordable purchases are offered', () => {
    expect(harvest(3).prices).toEqual([2, 3])
  })

  it('negative: declining, no food or a round without a harvest buys nothing', () => {
    expect(harvest(12)).toMatchObject({ sheep: 0, boar: 0, cattle: 0, food: 8 })
    expect(harvest(1, 2)).toMatchObject({ prices: [], sheep: 0 })
    expect(harvest(12, 2, 3)).toMatchObject({ prices: [], sheep: 0, food: 12 })
  })
})
