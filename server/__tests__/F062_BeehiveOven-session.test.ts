import { afterEach, describe, expect, it } from 'vitest'
import { accept, bake, cardSession, disposeCardSessions, goodsOf, playMinor } from './_helpers/single-card-session'

const CARD_ID = 'F062_BeehiveOven'
afterEach(disposeCardSessions)

describe('F062 Beehive Oven', () => {
  const setup = (inPlay = true) => cardSession({ reveal: ['grain-utilization'] }, player => {
    player.minorPlayed = inPlay ? [CARD_ID, 'G057_MasterOven'] : ['G057_MasterOven']
    player.resources.grain = 2
  })

  it('positive: playing it offers a bake at four food per grain', () => {
    const session = cardSession({}, player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { stone: 2, grain: 1 })
    })
    const response = accept(session, playMinor(session, CARD_ID))
    expect(goodsOf(response)).toMatchObject({ stone: 0, grain: 0, food: 4 })
  })

  it('positive: a bake that uses only another improvement gives one additional food', () => {
    expect(goodsOf(bake(setup(), { G057_MasterOven: 2 }))).toMatchObject({ grain: 0, food: 11 })
  })

  it.each([
    { breads: { [CARD_ID]: 2 }, food: 8 },
    { breads: { [CARD_ID]: 1, G057_MasterOven: 1 }, food: 9 },
  ])('negative: a bake that uses this card gives no additional food (total $food)', ({ breads, food }) => {
    expect(goodsOf(bake(setup(), breads)).food).toBe(food)
  })

  it('negative: without the card the other oven gives only its own food', () => {
    expect(goodsOf(bake(setup(false), { G057_MasterOven: 2 })).food).toBe(10)
  })
})
