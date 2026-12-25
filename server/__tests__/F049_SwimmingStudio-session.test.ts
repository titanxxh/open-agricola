import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offersCard, pick, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'F049_SwimmingStudio'
afterEach(disposeCardSessions)

describe('F049 Swimming Studio', () => {
  const setup = (wood: number) => cardSession({}, player => {
    player.minorPlayed = [CARD_ID]
    player.resources.wood = wood
  })

  it('positive: Fishing also exchanges one wood for three food', () => {
    const session = setup(2)
    const response = pick(session, use(session, 'fishing'), { paid: { wood: 1 }, gained: { food: 3 } })
    expect(goodsOf(response)).toMatchObject({ wood: 1, food: 4 })
  })

  it('negative: declining keeps the wood', () => {
    const session = setup(1)
    expect(goodsOf(skip(session, use(session, 'fishing')))).toMatchObject({ wood: 1, food: 1 })
  })

  it('negative: without wood, or on another space, nothing is offered', () => {
    expect(offersCard(use(setup(0), 'fishing'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(1), 'day-laborer'), CARD_ID)).toBe(false)
  })
})
