import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, bonusPointsOn, cardSession, disposeCardSessions, goodsOf, offersCard, skip, stock, storedOn, use } from './_helpers/single-card-session'

const CARD_ID = 'G124_Gelder'
afterEach(disposeCardSessions)

describe('G124 Gelder', () => {
  const setup = (sheep: number, food = 4) => cardSession({ reveal: ['sheep-market'] }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { food } } }
    stock(state, 'sheep-market', { sheep })
  })

  it('positive: playing it stores four food', () => {
    const response = playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(storedOn(response, CARD_ID, 'food')).toBe(4)
  })

  it('positive: taking a single animal removes one food for one stone and one point', () => {
    const session = setup(1)
    const response = accept(session, use(session, 'sheep-market'))
    expect(goodsOf(response)).toMatchObject({ sheep: 1, stone: 1, food: 0 })
    expect(storedOn(response, CARD_ID, 'food')).toBe(3)
    expect(bonusPointsOn(response, CARD_ID)).toBe(1)
  })

  it('negative: declining, two animals or an empty card gives nothing', () => {
    const session = setup(1)
    const declined = skip(session, use(session, 'sheep-market'))
    expect(goodsOf(declined).stone).toBe(0)
    expect(storedOn(declined, CARD_ID, 'food')).toBe(4)
    expect(offersCard(use(setup(2), 'sheep-market'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(1, 0), 'sheep-market'), CARD_ID)).toBe(false)
  })
})
