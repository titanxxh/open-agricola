import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, occupy, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'F161_Godfather'
afterEach(disposeCardSessions)

describe('F161 Godfather', () => {
  const setup = (occupied: string[], inPlay = true) => cardSession({ players: 4, round: 14 }, (player, state) => {
    player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
    occupy(state, 1, ...occupied)
    stock(state, 'western-quarry', { stone: 1 })
  })

  it.each([
    { wish: 'wish-children', space: 'western-quarry' },
    { wish: 'urgent-wish-children', space: 'fishing' },
  ])('positive: $space next to the occupied $wish gives one grain', ({ wish, space }) => {
    expect(goodsOf(use(setup([wish]), space)).grain).toBe(1)
  })

  it('negative: an unoccupied Wish for Children, a distant space or the card in hand gives nothing', () => {
    expect(goodsOf(use(setup([]), 'western-quarry')).grain).toBe(0)
    expect(goodsOf(use(setup(['wish-children']), 'fishing')).grain).toBe(0)
    expect(goodsOf(use(setup(['wish-children'], false), 'western-quarry')).grain).toBe(0)
  })
})
