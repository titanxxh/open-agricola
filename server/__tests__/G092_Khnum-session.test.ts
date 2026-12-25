import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { accept, cardSession, disposeCardSessions, graze, offersCard, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G092_Khnum'
afterEach(disposeCardSessions)

describe('G092 Khnum', () => {
  const play = (sheep: number, rooms = 2) => {
    const session = cardSession({}, player => {
      player.occupationHand = [CARD_ID]
      if (rooms === 3) player.roomTiles.push({ row: 0, col: 0 })
      player.rooms = rooms
      graze(player, 'sheep', sheep)
    })
    return { session, response: playOccupation(session, CARD_ID) }
  }
  const people = (response: ReturnType<typeof use>) => response.state.players[0]!.workers.filter(worker => worker.isActive).length

  it.each([
    { sheep: 4, rooms: 3 },
    { sheep: 8, rooms: 2 },
  ])('positive: with $sheep sheep and $rooms rooms the family grows', ({ sheep, rooms }) => {
    const { session, response } = play(sheep, rooms)
    expect(people(accept(session, response))).toBe(3)
  })

  it('negative: declining keeps two people', () => {
    const { session, response } = play(8)
    expect(people(skip(session, response))).toBe(2)
  })

  it.each([
    { sheep: 3, rooms: 3 },
    { sheep: 7, rooms: 2 },
  ])('negative: with $sheep sheep and $rooms rooms nothing is offered', ({ sheep, rooms }) => {
    const { response } = play(sheep, rooms)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(offersCard(response, CARD_ID)).toBe(false)
  })
})
