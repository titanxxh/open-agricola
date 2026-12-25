import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, stackOn, use } from './_helpers/single-card-session'

const CARD_ID = 'G145_ThatchersHelper'
afterEach(disposeCardSessions)

describe('G145 Thatchers Helper', () => {
  const PILE = ['reed', 'wood', 'wood', 'reed', 'wood', 'reed']
  const grow = (seat: number, food: number, stack = PILE) => {
    const session = cardSession({ players: 3, reveal: ['wish-children'] }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      player.cardStates = { [CARD_ID]: { stack: [...stack] } }
      player.resources.food = food
      state.players[seat]!.roomTiles.push({ row: 0, col: 0 })
      state.players[seat]!.rooms = 3
    })
    return { session, response: use(session, 'wish-children', seat) }
  }

  it('positive: playing it builds the pile', () => {
    const response = playOccupation(cardSession({ players: 3 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(stackOn(response, CARD_ID)).toEqual(PILE)
  })

  it.each([0, 1])('positive: after family growth by seat %s the top reed costs one food', seat => {
    const { session, response } = grow(seat, 2)
    const taken = accept(session, response)
    expect(goodsOf(taken)).toMatchObject({ reed: 1, food: 1 })
    expect(stackOn(taken, CARD_ID)).toEqual(PILE.slice(0, 5))
  })

  it('positive: a top wood is free', () => {
    const { session, response } = grow(1, 0, PILE.slice(0, 5))
    expect(goodsOf(accept(session, response))).toMatchObject({ wood: 1, food: 0 })
  })

  it('negative: declining, or a top reed without food, takes nothing', () => {
    const { session, response } = grow(1, 2)
    expect(stackOn(skip(session, response), CARD_ID)).toEqual(PILE)
    const broke = grow(1, 0)
    expect(offersCard(broke.response, CARD_ID)).toBe(false)
    expect(goodsOf(broke.response).reed).toBe(0)
  })
})
