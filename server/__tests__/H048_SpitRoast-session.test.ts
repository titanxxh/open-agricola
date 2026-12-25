import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, feedingOf, goodsOf, graze, ok, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'H048_SpitRoast'
afterEach(disposeCardSessions)

describe('H048 Spit Roast', () => {
  const setup = (sheep: number, inPlay = true) => cardSession({ round: 4 }, player => {
    player[inPlay ? 'minorPlayed' : 'minorHand'] = [CARD_ID]
    player.improvements = ['Major_Fireplace1']
    player.resources.food = 10
    graze(player, 'sheep', sheep)
  })
  const feed = (sheep: number, inPlay = true) => {
    const session = setup(2, inPlay)
    feedingOf(session)
    return goodsOf(ok(session.resolveChoice(0, 'confirm', {
      selections: sheep ? [{ sourceId: 'Major_Fireplace1', exchangeIndex: 0, count: sheep, sourceName: 'Fireplace' }] : [],
    }))).food
  }

  it.each([
    { sheep: 1, food: 6 + 2 + 1 },
    { sheep: 2, food: 6 + 4 + 1 },
  ])('positive: turning $sheep sheep into food while feeding gives one additional food', ({ sheep, food }) => {
    expect(feed(sheep)).toBe(food)
  })

  it('negative: turning nothing, or without the card, gives nothing', () => {
    expect(feed(0)).toBe(6)
    expect(feed(1, false)).toBe(8)
  })

  it('negative: outside the feeding phase nothing is added', () => {
    expect(goodsOf(turnIntoFood(setup(1), { sheep: 1 })).food).toBe(12)
  })
})
