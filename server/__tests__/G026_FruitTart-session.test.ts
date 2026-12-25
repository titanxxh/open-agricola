import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, playMinor, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G026_FruitTart'
afterEach(disposeCardSessions)

describe('G026 Fruit Tart', () => {
  const setup = (grain = 1) => cardSession({ reveal: ['vegetable-seeds'] }, player => {
    player.minorPlayed = [CARD_ID, 'G057_MasterOven']
    player.resources.grain = grain
  })
  const play = (improvements: string[]) => playMinor(cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.improvements = improvements
    player.resources.food = 1
  }), CARD_ID)

  it.each([
    { space: 'grain-seeds', total: { grain: 1, vegetable: 0, food: 5 } },
    { space: 'vegetable-seeds', total: { grain: 0, vegetable: 1, food: 5 } },
  ])('positive: $space also bakes bread', ({ space, total }) => {
    const session = setup()
    expect(goodsOf(accept(session, use(session, space)))).toMatchObject(total)
  })

  it('negative: declining, no grain or another space bakes nothing', () => {
    const session = setup()
    expect(goodsOf(skip(session, use(session, 'grain-seeds')))).toMatchObject({ grain: 2, food: 0 })
    expect(offersCard(use(setup(0), 'vegetable-seeds'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(), 'forest'), CARD_ID)).toBe(false)
  })

  it('negative: needs an oven', () => {
    expect(play(['Major_StoneOven']).state.players[0]!.minorPlayed).toContain(CARD_ID)
    expect(play(['Major_Fireplace1']).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
