import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, use } from './_helpers/single-card-session'

const CARD_ID = 'G076_MangroveTree'
afterEach(disposeCardSessions)

describe('G076 Mangrove Tree', () => {
  const setup = (seat = 0) => cardSession({}, (player, state) => {
    state.currentPlayerIndex = seat
    player.minorPlayed = [CARD_ID]
  })

  it.each([
    { space: 'reed-bank', total: { reed: 1, food: 0, wood: 1 } },
    { space: 'fishing', total: { reed: 0, food: 1, wood: 1 } },
  ])('positive: a person placed on $space also brings one wood', ({ space, total }) => {
    expect(goodsOf(use(setup(), space))).toMatchObject(total)
  })

  it('negative: another space, or an opponent\'s person, brings no wood', () => {
    expect(goodsOf(use(setup(), 'clay-pit'))).toMatchObject({ clay: 1, wood: 0 })
    const opponent = use(setup(1), 'fishing', 1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).wood)).toEqual([0, 0])
  })
})
