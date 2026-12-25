import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, goodsOf, graze, offers, offersCard, pick, skip, storedOn, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'H153_BasinMaker'
afterEach(disposeCardSessions)

describe('H153 Basin Maker', () => {
  const cook = (animal: 'boar' | 'sheep', count: number, wood: number) => {
    const session = cardSession({ players: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.improvements = ['Major_Fireplace1']
      player.resources.wood = wood
      graze(player, animal, count)
    })
    return { session, response: turnIntoFood(session, { [animal]: count }) }
  }

  it('positive: one boar places up to two wood', () => {
    const { session, response } = cook('boar', 1, 5)
    expect(offers(response).flatMap(offer => offer.paid?.wood ?? [])).toEqual([1, 2])
    const placed = pick(session, response, { paid: { wood: 2 } })
    expect(goodsOf(placed)).toMatchObject({ boar: 0, wood: 3, food: 2 })
    expect(storedOn(placed, CARD_ID, 'wood')).toBe(2)
  })

  it('positive: two boars place up to four wood', () => {
    expect(offers(cook('boar', 2, 5).response).flatMap(offer => offer.paid?.wood ?? [])).toEqual([1, 2, 3, 4])
  })

  it.each([
    { wood: 0, points: 0 },
    { wood: 1, points: 2 },
    { wood: 3, points: 3 },
    { wood: 6, points: 4 },
    { wood: 7, points: 5 },
  ])('positive: $wood wood on the card score $points points', ({ wood, points }) => {
    const response = cardSession({ players: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.cardStates = { [CARD_ID]: { counters: { wood } } }
    }).getState()
    expect(bonusScore(response, CARD_ID)).toBe(points)
  })

  it('negative: declining, no wood or cooking a sheep places nothing', () => {
    const { session, response } = cook('boar', 1, 1)
    expect(storedOn(skip(session, response), CARD_ID, 'wood')).toBe(0)
    expect(offersCard(cook('boar', 1, 0).response, CARD_ID)).toBe(false)
    expect(offersCard(cook('sheep', 1, 2).response, CARD_ID)).toBe(false)
  })
})
