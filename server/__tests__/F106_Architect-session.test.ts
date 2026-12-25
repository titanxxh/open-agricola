import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, select, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'F106_Architect'
afterEach(disposeCardSessions)

describe('F106 Architect', () => {
  const expand = (kind: 'rooms' | 'stables', tiles: { row: number; col: number }[], seat = 0) => {
    const session = cardSession({}, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      Object.assign(state.players[seat]!.resources, kind === 'rooms' ? { wood: 10, reed: 4 } : { wood: 4 })
    })
    const menu = use(session, 'farm-expansion', seat)
    const farm = waiting(menu).request.kind === 'farm-select' ? menu : accept(session, menu)
    return select(session, farm, { [kind]: tiles })
  }

  it.each([
    { kind: 'rooms' as const, tiles: [{ row: 0, col: 0 }], food: 2 },
    { kind: 'rooms' as const, tiles: [{ row: 0, col: 0 }, { row: 2, col: 1 }], food: 4 },
    { kind: 'stables' as const, tiles: [{ row: 2, col: 3 }, { row: 2, col: 4 }], food: 2 },
  ])('positive: building $kind gives $food food', ({ kind, tiles, food }) => {
    expect(goodsOf(expand(kind, tiles)).food).toBe(food)
  })

  it('negative: an opponent\'s building gives nothing', () => {
    const response = expand('stables', [{ row: 2, col: 4 }], 1)
    expect(response.state.players[1]!.stableTiles).toHaveLength(1)
    expect([0, 1].map(seat => goodsOf(response, seat).food)).toEqual([0, 0])
  })
})
