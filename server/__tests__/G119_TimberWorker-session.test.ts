import { afterEach, describe, expect, it } from 'vitest'
import { accept, cardSession, disposeCardSessions, goodsOf, offersCard, skip, use } from './_helpers/single-card-session'

const CARD_ID = 'G119_TimberWorker'
afterEach(disposeCardSessions)

describe('G119 Timber Worker', () => {
  const setup = (food = 0, seat = 0) => cardSession({}, (player, state) => {
    state.currentPlayerIndex = seat
    player.occupationPlayed = [CARD_ID]
    player.resources.food = food
  })
  const foodOnSpace = (response: ReturnType<typeof use>, id: string) => response.state.actionSpaces.find(space => space.id === id)!.resources.food

  it('positive: after Clay Pit one food moves to that space for one wood', () => {
    const session = setup(1)
    const response = accept(session, use(session, 'clay-pit'))
    expect(goodsOf(response)).toMatchObject({ clay: 1, food: 0, wood: 1 })
    expect(foodOnSpace(response, 'clay-pit')).toBe(1)
  })

  it('positive: food gained from the space itself can be used', () => {
    const session = setup()
    expect(goodsOf(accept(session, use(session, 'day-laborer')))).toMatchObject({ food: 1, wood: 1 })
  })

  it('negative: declining, no food or an opponent\'s action gives no wood', () => {
    const session = setup(1)
    const declined = skip(session, use(session, 'clay-pit'))
    expect(goodsOf(declined)).toMatchObject({ food: 1, wood: 0 })
    expect(foodOnSpace(declined, 'clay-pit')).toBe(0)
    expect(offersCard(use(setup(), 'clay-pit'), CARD_ID)).toBe(false)
    expect(offersCard(use(setup(1, 1), 'clay-pit', 1), CARD_ID)).toBe(false)
  })
})
