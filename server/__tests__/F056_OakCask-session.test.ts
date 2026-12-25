import { afterEach, describe, expect, it } from 'vitest'
import { anytime, anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, playMinor, storedOn } from './_helpers/single-card-session'

const CARD_ID = 'F056_OakCask'
afterEach(disposeCardSessions)

describe('F056 Oak Cask', () => {
  const TAKE = 'F056-oak-cask-take-all-food'
  const setup = (food: number) => cardSession({ round: 4 }, player => {
    player.minorPlayed = [CARD_ID]
    player.cardStates = { [CARD_ID]: { counters: { food } } }
    player.resources.food = 4
  })

  it('positive: stores one food when played', () => {
    const response = playMinor(cardSession({}, player => {
      player.minorHand = [CARD_ID]
      player.resources.wood = 1
    }), CARD_ID)
    expect(storedOn(response, CARD_ID, 'food')).toBe(1)
    expect(goodsOf(response)).toMatchObject({ wood: 0, food: 0 })
  })

  it('positive: stores one more food in the field phase', () => {
    const response = endRound(setup(1))
    expect(storedOn(response, CARD_ID, 'food')).toBe(2)
    expect(goodsOf(response).food).toBe(0)
  })

  it('positive: all food can be taken at any time', () => {
    const response = anytime(setup(3), TAKE)
    expect(goodsOf(response).food).toBe(7)
    expect(storedOn(response, CARD_ID, 'food')).toBe(0)
  })

  it('negative: once emptied the card stores nothing and offers nothing', () => {
    const session = setup(3)
    expect(anytimeIds(anytime(session, TAKE))).not.toContain(TAKE)
    expect(storedOn(endRound(session), CARD_ID, 'food')).toBe(0)
  })
})
