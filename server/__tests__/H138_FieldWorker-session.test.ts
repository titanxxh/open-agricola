import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { cardSession, disposeCardSessions, field, goodsOf, select, use } from './_helpers/single-card-session'

const CARD_ID = 'H138_FieldWorker'
afterEach(disposeCardSessions)

describe('H138 Field Worker', () => {
  const sow = (players: number, seat: number) => {
    const session = cardSession({ players, reveal: ['grain-utilization'] }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      state.players[seat]!.fields = [field(0, 1), field(0, 2)]
      state.players[seat]!.resources.grain = 2
    })
    return select(session, use(session, 'grain-utilization', seat), {
      crops: [{ row: 0, col: 1, crop: 'grain' }, { row: 0, col: 2, crop: 'grain' }],
    })
  }

  it('positive: playing it gives two wood', () => {
    const response = playOccupation(cardSession({ players: 4 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(goodsOf(response).wood).toBe(2)
  })

  it.each([
    { players: 4, total: { food: 1, grain: 0 } },
    { players: 3, total: { food: 0, grain: 1 } },
  ])('positive: with $players players another player sowing two fields gives $total', ({ players, total }) => {
    expect(goodsOf(sow(players, 1))).toMatchObject(total)
  })

  it('negative: the owner\'s own sowing gives nothing', () => {
    const response = sow(4, 0)
    expect(response.state.players[0]!.fields.every(tile => tile.stacks.length === 1)).toBe(true)
    expect(goodsOf(response)).toMatchObject({ food: 0, grain: 0 })
  })
})
