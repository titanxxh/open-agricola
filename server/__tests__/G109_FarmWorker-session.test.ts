import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offersCard, pick, select, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G109_FarmWorker'
afterEach(disposeCardSessions)

describe('G109 Farm Worker', () => {
  const plow = (goods: { wood?: number; stone?: number }, seat = 0) => {
    const session = cardSession({}, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, goods)
    })
    return { session, response: select(session, use(session, 'farmland', seat), { tile: { row: 0, col: 1 } }) }
  }

  it.each(['wood', 'stone'] as const)('positive: plowing one field turns one %s into three food', good => {
    const { session, response } = plow({ wood: 2, stone: 2 })
    const sold = pick(session, response, { paid: { [good]: 1 }, gained: { food: 3 } })
    expect(goodsOf(sold)).toMatchObject({ wood: 2, stone: 2, food: 3, [good]: 1 })
    expect(offersCard(sold, CARD_ID)).toBe(false)
  })

  it('negative: declining, no building resource or an opponent\'s plowing sells nothing', () => {
    const { session, response } = plow({ wood: 1 })
    expect(goodsOf(skip(session, response))).toMatchObject({ wood: 1, food: 0 })
    expect(offersCard(plow({}).response, CARD_ID)).toBe(false)
    expect(offersCard(plow({ wood: 1 }, 1).response, CARD_ID)).toBe(false)
  })
})
