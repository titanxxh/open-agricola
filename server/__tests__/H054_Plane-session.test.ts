import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, feedingOf, goodsOf, ok, waiting } from './_helpers/single-card-session'

const CARD_ID = 'H054_Plane'
afterEach(disposeCardSessions)

const convert = (cardId: string, paid: 'wood' | 'clay', { inPlay = true, count = 1 } = {}) => {
  const session = cardSession({ round: 4 }, player => {
    player[inPlay ? 'minorPlayed' : 'minorHand'] = [CARD_ID]
    player.improvements = [cardId]
    Object.assign(player.resources, { food: 10, wood: 3, clay: 3 })
  })
  const feeding = feedingOf(session)
  expect(waiting(feeding).request.kind).toBe('feed')
  const response = ok(session.resolveChoice(0, 'confirm', {
    selections: count ? [{ sourceId: cardId, exchangeIndex: 0, count, sourceName: cardId }] : [],
  }))
  return { spent: 3 - goodsOf(response)[paid], food: goodsOf(response).food }
}

describe('H054 Plane', () => {
  it.each(['Major_Joinery', 'Major_Joinery2'])('gives 1 additional food for the wood turned with %s', cardId => {
    expect(convert(cardId, 'wood')).toEqual({ spent: 1, food: 6 + 2 + 1 })
  })

  it('gives nothing when the Joinery is not used', () => {
    expect(convert('Major_Joinery', 'wood', { count: 0 })).toEqual({ spent: 0, food: 6 })
  })

  it('gives nothing for the Pottery', () => {
    expect(convert('Major_Pottery', 'clay')).toEqual({ spent: 1, food: 6 + 2 })
  })

  it('gives nothing while the card is in hand', () => {
    expect(convert('Major_Joinery', 'wood', { inPlay: false })).toEqual({ spent: 1, food: 6 + 2 })
  })
})
