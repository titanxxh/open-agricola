import { afterEach, describe, expect, it } from 'vitest'
import { anytime, anytimeIds, cardSession, disposeCardSessions, goodsOf, use } from './_helpers/single-card-session'

const CARD_ID = 'H013_BuildersTrowel'
afterEach(disposeCardSessions)

describe('H013 Builders Trowel', () => {
  const RENOVATE = 'H013-builders-trowel-renovate'
  const setup = (clay: number, houseType: 'wood' | 'clay' = 'wood') => cardSession({}, player => {
    player.minorPlayed = [CARD_ID]
    player.houseType = houseType
    Object.assign(player.resources, { clay, reed: 1, stone: 2 })
  })

  it('positive: renovates to clay without placing a person, paying the usual cost', () => {
    const session = setup(3)
    const response = anytime(session, RENOVATE)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(goodsOf(response)).toMatchObject({ clay: 1, reed: 0 })
    expect(use(session, 'fishing').state.players[0]!.resources.food).toBe(1)
  })

  it('negative: one clay is too little, and a clay house cannot be renovated this way', () => {
    for (const session of [setup(1), setup(2, 'clay')]) {
      expect(anytimeIds(session.getState())).not.toContain(RENOVATE)
      expect(session.takeAnytimeAction(0, RENOVATE).ok).toBe(false)
    }
  })
})
