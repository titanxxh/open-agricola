import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, offersCard, select, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G020_GuestPlow'
afterEach(disposeCardSessions)

describe('G020 Guest Plow', () => {
  const setup = (rooms: number) => cardSession({ reveal: ['cultivation'] }, player => {
    player.minorPlayed = [CARD_ID]
    if (rooms === 3) player.roomTiles.push({ row: 0, col: 0 })
    player.rooms = rooms
  })

  it.each(['farmland', 'cultivation'])('positive: with more rooms than people %s plows one additional field', space => {
    const session = setup(3)
    const extra = select(session, accept(session, use(session, space)), { tile: { row: 0, col: 1 } })
    const response = select(session, extra, { tile: { row: 0, col: 2 } })
    expect(response.state.players[0]!.fields).toHaveLength(2)
  })

  it('negative: declining plows only the field of the space', () => {
    const session = setup(3)
    const response = select(session, skip(session, use(session, 'farmland')), { tile: { row: 0, col: 1 } })
    expect(response.state.players[0]!.fields).toHaveLength(1)
  })

  it('negative: with as many rooms as people nothing is offered', () => {
    expect(offersCard(use(setup(2), 'farmland'), CARD_ID)).toBe(false)
  })
})
