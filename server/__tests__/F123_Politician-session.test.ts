import { afterEach, describe, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-play-lifecycle'
import { anytime, anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, pick } from './_helpers/single-card-session'

const CARD_ID = 'F123_Politician'
afterEach(disposeCardSessions)

describe('F123 Politician', () => {
  const EXCHANGE = 'F123-politician-exchange'
  const setup = (goods: { reed?: number; stone?: number }) => cardSession({}, player => {
    player.occupationPlayed = [CARD_ID]
    Object.assign(player.resources, goods)
  })

  it('positive: playing it gives one stone', () => {
    const response = playOccupation(cardSession({}, player => { player.occupationHand = [CARD_ID] }), CARD_ID)
    expect(goodsOf(response).stone).toBe(1)
  })

  it('positive: exchanges reed for stone and stone for reed, twice per round', () => {
    const session = setup({ reed: 2 })
    expect(goodsOf(anytime(session, EXCHANGE))).toMatchObject({ reed: 1, stone: 1 })
    const response = pick(session, anytime(session, EXCHANGE), { paid: { stone: 1 }, gained: { reed: 1 } })
    expect(goodsOf(response)).toMatchObject({ reed: 2, stone: 0 })
    expect(anytimeIds(response)).not.toContain(EXCHANGE)
    expect(session.takeAnytimeAction(0, EXCHANGE).ok).toBe(false)
  })

  it('positive: the next round allows two more exchanges', () => {
    const session = setup({ stone: 1 })
    anytime(session, EXCHANGE)
    anytime(session, EXCHANGE)
    endRound(session)
    expect(goodsOf(anytime(session, EXCHANGE))).toMatchObject({ reed: 1, stone: 0 })
  })

  it('negative: without reed and stone nothing is offered', () => {
    expect(setup({}).takeAnytimeAction(0, EXCHANGE).ok).toBe(false)
  })
})
