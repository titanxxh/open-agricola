import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, graze, offersCard, pick, skip, storedOn, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'F154_CabbageLover'
afterEach(disposeCardSessions)

describe('F154 Cabbage Lover', () => {
  const cook = (goods: { vegetable?: number; sheep?: number }, clay: number) => {
    const session = cardSession({ players: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      if (goods.sheep) graze(player, 'sheep', goods.sheep)
      Object.assign(player.resources, goods, { clay })
    })
    return { session, response: turnIntoFood(session, goods) }
  }

  it('positive: playing it gives one vegetable', () => {
    const response = playOccupation(cardSession({ players: 4 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(goodsOf(response).vegetable).toBe(1)
  })

  it('positive: two vegetables turned into food place up to two clay', () => {
    const { session, response } = cook({ vegetable: 2 }, 3)
    const placed = pick(session, response, { paid: { clay: 2 } })
    expect(goodsOf(placed)).toMatchObject({ vegetable: 0, clay: 1, food: 4 })
    expect(storedOn(placed, CARD_ID, 'clay')).toBe(2)
    expect(bonusScore(placed, CARD_ID)).toBe(2)
  })

  it('positive: at most five clay score', () => {
    const response = cardSession({ players: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.cardStates = { [CARD_ID]: { counters: { clay: 7 } } }
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(5)
  })

  it('negative: declining, no clay or cooking a sheep places nothing', () => {
    const { session, response } = cook({ vegetable: 1 }, 1)
    expect(storedOn(skip(session, response), CARD_ID, 'clay')).toBe(0)
    expect(offersCard(cook({ vegetable: 1 }, 0).response, CARD_ID)).toBe(false)
    expect(offersCard(cook({ sheep: 1 }, 1).response, CARD_ID)).toBe(false)
  })
})
