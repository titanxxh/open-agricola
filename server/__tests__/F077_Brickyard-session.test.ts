import { afterEach, describe, expect, it } from 'vitest'
import { anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, offers, ok, storedOn, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'F077_Brickyard'
afterEach(disposeCardSessions)

describe('F077 Brickyard', () => {
  const setup = (stored: number, clay = 0) => cardSession({ round: 1 }, player => {
    player.minorPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { clay: stored } } }
    player.resources.clay = clay
  })

  it('positive: without clay the preparation phase adds one clay to the card', () => {
    const response = endRound(setup(1))
    expect(storedOn(response, CARD_ID, 'clay')).toBe(2)
    expect(goodsOf(response).clay).toBe(0)
  })

  it('positive: the fourth clay moves the whole pile to the supply', () => {
    const response = endRound(setup(3))
    expect(storedOn(response, CARD_ID, 'clay')).toBe(0)
    expect(goodsOf(response).clay).toBe(4)
  })

  it('negative: with clay in supply nothing is added', () => {
    const response = endRound(setup(1, 1))
    expect(storedOn(response, CARD_ID, 'clay')).toBe(1)
    expect(goodsOf(response).clay).toBe(1)
  })

  it('negative: clay cannot be discarded while the card is in play', () => {
    expect(anytimeIds(use(setup(0, 1), 'fishing'))).toContain('discard-goods')
    const session = setup(0, 1)
    use(session, 'fishing')
    const menu = ok(session.takeAnytimeAction(0, 'discard-goods'))
    expect(JSON.stringify(waiting(menu).request)).toContain('food')
    expect(offers(menu).some(entry => entry.value.includes('clay'))).toBe(false)
  })
})
