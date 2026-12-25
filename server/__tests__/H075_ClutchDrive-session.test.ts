import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H075_ClutchDrive'
afterEach(disposeCardSessions)

describe('H075 Clutch Drive', () => {
  const setup = (wood: number) => cardSession({ round: 2, reveal: ['sheep-market', 'grain-utilization'] }, (player, state) => {
    player.minorPlayed = [CARD_ID]
    player.resources.wood = wood
    state.roundActionOrder = ['sheep-market', ...state.roundActionOrder.filter(id => id !== 'sheep-market')]
    stock(state, 'sheep-market', { sheep: 1 })
  })

  it('positive: one wood in supply and the round 1 space give one wood', () => {
    expect(goodsOf(use(setup(1), 'sheep-market'))).toMatchObject({ sheep: 1, wood: 2 })
  })

  it('negative: another amount of wood, or a space on the game board, gives nothing', () => {
    expect(goodsOf(use(setup(2), 'sheep-market')).wood).toBe(2)
    expect(goodsOf(use(setup(0), 'sheep-market')).wood).toBe(0)
    expect(goodsOf(use(setup(1), 'fishing')).wood).toBe(1)
  })
})
