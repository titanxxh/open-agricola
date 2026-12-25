import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H124_StoneCarrier'
afterEach(disposeCardSessions)

describe('H124 Stone Carrier', () => {
  const setup = (food: number) => cardSession({ players: 3, round: 10, reveal: ['western-quarry'] }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    player.resources.food = food
    stock(state, 'western-quarry', { stone: 1 })
  })

  it('positive: playing it gives one stone', () => {
    const response = playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(goodsOf(response).stone).toBe(1)
  })

  it('positive: a quarry gives one additional stone', () => {
    expect(goodsOf(use(setup(0), 'western-quarry')).stone).toBe(2)
  })

  it('positive: Resource Market sells one additional stone for one food', () => {
    const base = goodsOf(skipOffer())
    const session = setup(1)
    const bought = goodsOf(accept(session, use(session, 'resource-market')))
    expect(bought.stone).toBe(base.stone + 1)
    expect(bought.food).toBe(base.food - 1)
  })

  it('negative: another space gives no stone, and Resource Market sells nothing without food', () => {
    expect(goodsOf(use(setup(1), 'clay-pit')).stone).toBe(0)
    expect(offersCard(use(setup(0), 'resource-market'), CARD_ID)).toBe(false)
  })

  function skipOffer() {
    const session = setup(1)
    return skip(session, use(session, 'resource-market'))
  }
})
