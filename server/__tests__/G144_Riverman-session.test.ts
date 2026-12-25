import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, pick, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G144_Riverman'
afterEach(disposeCardSessions)

describe('G144 Riverman', () => {
  const setup = (food: number) => cardSession({ players: 3 }, player => {
    player.occupationPlayed = [CARD_ID]
    player.resources.food = food
  })

  it.each([
    { wanted: { gained: { food: 2 } }, total: { reed: 1, food: 3 } },
    { wanted: { paid: { food: 1 }, gained: { reed: 1 } }, total: { reed: 2, food: 0 } },
  ])('positive: a person on Reed Bank brings $total', ({ wanted, total }) => {
    const session = setup(1)
    expect(goodsOf(pick(session, use(session, 'reed-bank'), wanted))).toMatchObject(total)
  })

  it('negative: declining, or another space, brings nothing', () => {
    const session = setup(1)
    expect(goodsOf(skip(session, use(session, 'reed-bank')))).toMatchObject({ reed: 1, food: 1 })
    expect(offersCard(use(setup(1), 'fishing'), CARD_ID)).toBe(false)
  })

  it('negative: without food the additional reed cannot be bought', () => {
    const session = setup(0)
    const offer = use(session, 'reed-bank')
    expect(goodsOf(accept(session, offer))).toMatchObject({ reed: 1, food: 2 })
  })
})
