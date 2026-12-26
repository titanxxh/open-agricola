import { afterEach, describe, expect, it } from 'vitest'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { anytime, anytimeIds, cardSession, disposeCardSessions, endRound, goodsOf, ok, scheduled } from './_helpers/single-card-session'

const CARD_ID = 'G046_BeanHole'
const ANYTIME_ID = 'G046-bean-hole-anytime'
afterEach(disposeCardSessions)

const setup = (round = 5, vegetable = 2, played = true) => {
  const session = cardSession({ round }, (player, state) => {
    if (played) player.minorPlayed = [CARD_ID]
    player.resources.vegetable = vegetable
    for (const seat of state.players) seat.resources.food = 10
  })
  ok(session.takeAction(0, 'farmland'))
  return session
}

describe('G046 Bean Hole', () => {
  it('turns 1 vegetable into 5 food on the next round space and pays it at the start of that round', () => {
    const session = setup()
    const response = anytime(session, ANYTIME_ID)
    expect(goodsOf(response)).toMatchObject({ vegetable: 1, food: 10 })
    expect(scheduled(response, CARD_ID)).toEqual([[6, { food: 5 }]])
    const next = restoreSession(session)
    ok(next.commitSelectionChoice(0, { tile: { row: 0, col: 1 } }))
    expect(goodsOf(endRound(next)).food).toBe(15)
    next.dispose()
  })

  it('can be used several times', () => {
    const session = setup()
    anytime(session, ANYTIME_ID)
    const response = anytime(session, ANYTIME_ID)
    expect(goodsOf(response).vegetable).toBe(0)
    expect(scheduled(response, CARD_ID).reduce((sum, [, goods]) => sum + (goods.food ?? 0), 0)).toBe(10)
    expect(anytimeIds(response)).not.toContain(ANYTIME_ID)
  })

  it('does not count as an exchange', () => {
    const response = anytime(setup(), ANYTIME_ID)
    expect(response.state.events.some(event => event.type === 'resource.exchanged')).toBe(false)
  })

  it.each([
    { name: 'without a vegetable', session: () => setup(5, 0) },
    { name: 'in round 14', session: () => setup(14) },
    { name: 'when the card is not in play', session: () => setup(5, 2, false) },
  ])('is not offered $name', ({ session }) => {
    expect(anytimeIds(session().getState())).not.toContain(ANYTIME_ID)
  })
})
