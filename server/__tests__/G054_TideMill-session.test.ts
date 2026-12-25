import { afterEach, describe, expect, it } from 'vitest'
import { anytime, anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'G054_TideMill'
afterEach(disposeCardSessions)

describe('G054 Tide Mill', () => {
  const PLACE = 'G054-tide-mill-place-food'
  const setup = (grain: number, round = 2) => cardSession({ round }, player => {
    player.minorPlayed = [CARD_ID]
    player.resources.grain = grain
  })

  it('positive: one grain places three food on the next round space, and they arrive', () => {
    const session = setup(2)
    const response = anytime(session, PLACE)
    expect(goodsOf(response)).toMatchObject({ grain: 1, food: 0 })
    expect(scheduled(response, CARD_ID)).toEqual([[3, { food: 3 }]])
    expect(goodsOf(endRound(session)).food).toBe(3)
  })

  it('positive: can be used again in the next round, but only once per round', () => {
    const session = setup(3)
    expect(anytimeIds(anytime(session, PLACE))).not.toContain(PLACE)
    expect(session.takeAnytimeAction(0, PLACE).ok).toBe(false)
    endRound(session)
    expect(scheduled(anytime(session, PLACE), CARD_ID)).toEqual([[4, { food: 3 }]])
  })

  it('negative: without grain, or in the last round, nothing can be placed', () => {
    expect(setup(0).takeAnytimeAction(0, PLACE).ok).toBe(false)
    expect(setup(1, 14).takeAnytimeAction(0, PLACE).ok).toBe(false)
  })
})
