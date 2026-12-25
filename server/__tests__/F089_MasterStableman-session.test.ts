import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, select, skip, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'F089_MasterStableman'
afterEach(disposeCardSessions)

describe('F089 Master Stableman', () => {
  const market = (sheep: number, wood = 2) => cardSession({ reveal: ['sheep-market'] }, (player, state) => {
    player.occupationPlayed = [CARD_ID]
    player.resources.wood = wood
    stock(state, 'sheep-market', { sheep })
  })

  it('positive: before taking two sheep two stables cost one wood each', () => {
    const session = market(2)
    const farm = accept(session, use(session, 'sheep-market'))
    expect(goodsOf(farm).sheep).toBe(0)
    const response = select(session, farm, { stables: [{ row: 2, col: 3 }, { row: 2, col: 4 }] })
    expect(response.state.players[0]!.stableTiles).toHaveLength(2)
    expect(goodsOf(response)).toMatchObject({ wood: 0, sheep: 2 })
  })

  it('negative: a third stable is rejected', () => {
    const session = market(2, 3)
    accept(session, use(session, 'sheep-market'))
    expect(session.commitSelectionChoice(0, { stables: [{ row: 2, col: 2 }, { row: 2, col: 3 }, { row: 2, col: 4 }] }).ok).toBe(false)
  })

  it('negative: declining builds nothing', () => {
    const session = market(3)
    const response = skip(session, use(session, 'sheep-market'))
    expect(response.state.players[0]!.stableTiles).toHaveLength(0)
    expect(goodsOf(response)).toMatchObject({ wood: 2, sheep: 3 })
  })

  it('negative: one sheep, or no wood, brings no offer', () => {
    expect(offersCard(use(market(1), 'sheep-market'), CARD_ID)).toBe(false)
    expect(goodsOf(use(market(2, 0), 'sheep-market')).sheep).toBe(2)
  })
})
