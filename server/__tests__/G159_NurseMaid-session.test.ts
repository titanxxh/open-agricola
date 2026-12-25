import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offersCard, pick, use } from './_helpers/single-card-session'

const CARD_ID = 'G159_NurseMaid'
afterEach(disposeCardSessions)

describe('G159 Nurse Maid', () => {
  const grow = (people: number, ownPeople = 2, seat = 1) => {
    const session = cardSession({ players: 4, reveal: ['wish-children'] }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      player.workers.slice(0, ownPeople).forEach(worker => { worker.isActive = true })
      const grower = state.players[seat]!
      grower.workers.slice(0, people).forEach(worker => { worker.isActive = true })
      grower.roomTiles.push({ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 })
      grower.rooms = 5
    })
    return { session, response: use(session, 'wish-children', seat) }
  }

  it('positive: another player with one person more gives one food', () => {
    expect(goodsOf(grow(2).response).food).toBe(1)
  })

  it('positive: another player with two people more gives a good of choice', () => {
    const { session, response } = grow(3)
    expect(goodsOf(pick(session, response, { gained: { cattle: 1 } }))).toMatchObject({ cattle: 1, food: 0 })
  })

  it('negative: an equal family, or the owner\'s own growth, gives nothing', () => {
    const equal = grow(2, 3)
    expect(offersCard(equal.response, CARD_ID)).toBe(false)
    expect(goodsOf(equal.response).food).toBe(0)
    expect(goodsOf(grow(2, 2, 0).response).food).toBe(0)
  })
})
