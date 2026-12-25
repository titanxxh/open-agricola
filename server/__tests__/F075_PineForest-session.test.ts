import { afterEach, describe, expect, it } from 'vitest'
import { anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, offers, ok, storedOn, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'F075_PineForest'
afterEach(disposeCardSessions)

describe('F075 Pine Forest', () => {
  const setup = (stored: number, wood = 0) => cardSession({ round: 1 }, player => {
    player.minorPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { wood: stored } } }
    player.resources.wood = wood
  })

  it('positive: without wood the preparation phase adds one wood to the card', () => {
    const response = endRound(setup(1))
    expect(storedOn(response, CARD_ID, 'wood')).toBe(2)
    expect(goodsOf(response).wood).toBe(0)
  })

  it('positive: the fifth wood moves the whole pile to the supply', () => {
    const response = endRound(setup(4))
    expect(storedOn(response, CARD_ID, 'wood')).toBe(0)
    expect(goodsOf(response).wood).toBe(5)
  })

  it('negative: with wood in supply nothing is added', () => {
    const response = endRound(setup(1, 1))
    expect(storedOn(response, CARD_ID, 'wood')).toBe(1)
    expect(goodsOf(response).wood).toBe(1)
  })

  it('negative: wood cannot be discarded while the card is in play', () => {
    expect(anytimeIds(use(setup(0, 1), 'fishing'))).toContain('discard-goods')
    const session = setup(0, 1)
    use(session, 'fishing')
    const menu = ok(session.takeAnytimeAction(0, 'discard-goods'))
    expect(JSON.stringify(waiting(menu).request)).toContain('food')
    expect(offers(menu).some(entry => entry.value.includes('wood'))).toBe(false)
  })
})
