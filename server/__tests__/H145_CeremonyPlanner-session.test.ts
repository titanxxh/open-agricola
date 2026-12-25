import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, goodsOf, select, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'H145_CeremonyPlanner'
afterEach(disposeCardSessions)

describe('H145 Ceremony Planner', () => {
  const build = (players: number, seat: number, reed: number) => {
    const session = cardSession({ players }, (player, state) => {
      state.currentPlayerIndex = seat
      player.occupationPlayed = [CARD_ID]
      Object.assign(state.players[seat]!.resources, { wood: 5, reed })
    })
    const menu = use(session, 'farm-expansion', seat)
    const farm = waiting(menu).request.kind === 'farm-select' ? menu : accept(session, menu)
    return select(session, farm, { rooms: [{ row: 0, col: 0 }] })
  }

  it('positive: playing it gives one reed', () => {
    const response = playOccupation(cardSession({ players: 3 }, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(goodsOf(response).reed).toBe(1)
  })

  it.each([3, 4])('positive: with %s players another player building a room gives one reed', players => {
    const response = build(players, 1, 2)
    expect(response.state.players[1]!.rooms).toBe(3)
    expect(goodsOf(response).reed).toBe(1)
  })

  it('positive: with three players the owner gets one reed before building', () => {
    const response = build(3, 0, 2)
    expect(response.state.players[0]!.rooms).toBe(3)
    expect(goodsOf(response).reed).toBe(1)
  })

  it('positive: that reed can pay for the room itself', () => {
    const response = build(3, 0, 1)
    expect(response.state.players[0]!.rooms).toBe(3)
    expect(goodsOf(response).reed).toBe(0)
  })

  it('negative: with four players the owner\'s own room gives nothing', () => {
    const response = build(4, 0, 2)
    expect(response.state.players[0]!.rooms).toBe(3)
    expect(goodsOf(response).reed).toBe(0)
  })

  it('negative: another player building only a stable gives nothing', () => {
    const session = cardSession({ players: 3 }, (player, state) => {
      state.currentPlayerIndex = 1
      player.occupationPlayed = [CARD_ID]
      state.players[1]!.resources.wood = 2
    })
    const response = select(session, use(session, 'farm-expansion', 1), { stables: [{ row: 2, col: 4 }] })
    expect(goodsOf(response).reed).toBe(0)
  })
})
