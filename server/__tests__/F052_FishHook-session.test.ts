import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'F052_FishHook'
afterEach(disposeCardSessions)

describe('F052 Fish Hook', () => {
  const setup = (food = 2) => cardSession({}, (player, state) => {
    player.minorPlayed = [CARD_ID]
    stock(state, 'fishing', { food })
  })
  const fishing = (response: ReturnType<typeof use>) => response.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food

  it.each([
    { space: 'reed-bank', total: { reed: 1, food: 1 } },
    { space: 'day-laborer', total: { reed: 0, food: 3 } },
  ])('positive: using $space next to Fishing takes one food from Fishing', ({ space, total }) => {
    const session = setup()
    const response = accept(session, use(session, space))
    expect(goodsOf(response)).toMatchObject(total)
    expect(fishing(response)).toBe(1)
  })

  it('negative: declining, an empty Fishing space or a distant space takes nothing', () => {
    const session = setup()
    const declined = skip(session, use(session, 'reed-bank'))
    expect(goodsOf(declined).food).toBe(0)
    expect(fishing(declined)).toBe(2)

    expect(offersCard(use(setup(0), 'reed-bank'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(), 'forest'), CARD_ID)).toBe(false)
  })
})
