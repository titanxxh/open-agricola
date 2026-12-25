import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, goodsOf, playMinor } from './_helpers/single-card-session'

const CARD_ID = 'F013_FlatHill'
afterEach(disposeCardSessions)

describe('F013 Flat Hill', () => {
  const setup = (planted: number, houseType: 'wood' | 'clay' = 'wood') => cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.houseType = houseType
    player.fields = [0, 1, 2, 3].map(index => field(index % 2, 1 + (index >> 1), index < planted ? 'grain' : undefined))
  })

  it('positive: renovates the wooden house to clay without paying', () => {
    const response = playMinor(setup(4), CARD_ID)
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.houseType).toBe('clay')
    expect(goodsOf(response)).toMatchObject({ clay: 0, reed: 0 })
  })

  it.each([
    { planted: 3, houseType: 'wood' as const },
    { planted: 4, houseType: 'clay' as const },
  ])('negative: cannot be played with $planted planted fields and a $houseType house', ({ planted, houseType }) => {
    const response = playMinor(setup(planted, houseType), CARD_ID)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(response.state.players[0]!.houseType).toBe(houseType)
  })
})
