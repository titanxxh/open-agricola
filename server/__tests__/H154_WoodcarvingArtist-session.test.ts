import { afterEach, describe, expect, it } from 'vitest'
import { bonusPointsOn, cardSession, disposeCardSessions, goodsOf, offers, offersCard, pick, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'H154_WoodcarvingArtist'
afterEach(disposeCardSessions)

describe('H154 Woodcarving Artist', () => {
  const setup = (wood: number) => cardSession({ players: 4 }, player => {
    player.occupationPlayed = [CARD_ID]
    player.resources.wood = wood
  })

  it('positive: Traveling Players sells grain and reed for one wood each', () => {
    const session = setup(2)
    const response = pick(session, use(session, 'traveling-players'), { paid: { wood: 2 }, gained: { grain: 1, reed: 1 } })
    expect(goodsOf(response)).toMatchObject({ wood: 0, grain: 1, reed: 1, food: 1 })
    expect(bonusPointsOn(response, CARD_ID)).toBe(0)
  })

  it('positive: three wood buy all three', () => {
    const session = setup(3)
    const response = pick(session, use(session, 'traveling-players'), { paid: { wood: 3 } })
    expect(goodsOf(response)).toMatchObject({ wood: 0, grain: 1, reed: 1 })
    expect(bonusPointsOn(response, CARD_ID)).toBe(1)
  })

  it('negative: one wood offers only single purchases', () => {
    const paid = offers(use(setup(1), 'traveling-players')).flatMap(offer => offer.paid?.wood ?? [])
    expect(paid).toEqual([1, 1, 1])
  })

  it('negative: declining, no wood or another space buys nothing', () => {
    const session = setup(3)
    expect(goodsOf(skip(session, use(session, 'traveling-players')))).toMatchObject({ wood: 3, grain: 0, reed: 0 })
    expect(offersCard(use(setup(0), 'traveling-players'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(3), 'fishing'), CARD_ID)).toBe(false)
  })
})
