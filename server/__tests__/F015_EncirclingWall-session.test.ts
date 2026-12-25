import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, playMinor, select, skip } from './_helpers/single-card-session'

const CARD_ID = 'F015_EncirclingWall'
afterEach(disposeCardSessions)

describe('F015 Encircling Wall', () => {
  const setup = (stone = 4) => cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.pastures = []
    player.resources.stone = stone
  })

  it('positive: playing it fences one space without wood', () => {
    const session = setup()
    const response = select(session, accept(session, playMinor(session, CARD_ID)), { edges: ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5'] })
    expect(response.state.players[0]!.pastures).toHaveLength(1)
    expect(goodsOf(response)).toMatchObject({ stone: 0, wood: 0 })
  })

  it('negative: declining fences nothing, and three stone cannot pay for the card', () => {
    const session = setup()
    const response = skip(session, playMinor(session, CARD_ID))
    expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.pastures).toHaveLength(0)

    expect(playMinor(setup(3), CARD_ID).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
