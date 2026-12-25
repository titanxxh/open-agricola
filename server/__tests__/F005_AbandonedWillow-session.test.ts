import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, goodsOf, playMinor, select } from './_helpers/single-card-session'

const CARD_ID = 'F005_AbandonedWillow'
afterEach(disposeCardSessions)

describe('F005 Abandoned Willow', () => {
  const setup = (crop?: 'grain') => cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.fields = [field(2, 3, 'vegetable'), field(2, 4, crop)]
  })

  it('positive: returns the empty field, gives four wood and passes the card on', () => {
    const session = setup()
    const response = select(session, playMinor(session, CARD_ID), { positions: [{ row: 2, col: 4 }] })
    const [owner, next] = response.state.players
    expect(owner!.fields.map(tile => tile.col)).toEqual([3])
    expect(owner!.resources.wood).toBe(4)
    expect(next!.minorHand).toContain(CARD_ID)
  })

  it('negative: the planted field cannot be returned', () => {
    const session = setup()
    playMinor(session, CARD_ID)
    expect(session.commitSelectionChoice(0, { positions: [{ row: 2, col: 3 }] }).ok).toBe(false)
  })

  it('negative: without an empty field the card stays in hand', () => {
    const response = playMinor(setup('grain'), CARD_ID)
    expect(response.state.players[0]!.minorHand).toContain(CARD_ID)
    expect(goodsOf(response).wood).toBe(0)
  })
})
