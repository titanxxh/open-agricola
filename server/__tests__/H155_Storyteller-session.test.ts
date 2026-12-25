import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, offers, offersCard, ok, settle, stock, use } from './_helpers/single-card-session'

const CARD_ID = 'H155_Storyteller'
afterEach(disposeCardSessions)

describe('H155 Storyteller', () => {
  const buy = (index: number, food = 1) => {
    const session = cardSession({ players: 4 }, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      stock(state, 'traveling-players', { food })
    })
    const response = use(session, 'traveling-players')
    const after = settle(session, ok(session.resolveChoice(0, offers(response)[index]!.value)))
    const { vegetable, boar, cattle, food: left } = goodsOf(after)
    return { vegetable, boar, cattle, food: left, space: after.state.actionSpaces.find(space => space.id === 'traveling-players')!.resources.food }
  }

  it.each([
    { index: 0, total: { vegetable: 1, boar: 0, cattle: 0, food: 2, space: 1 } },
    { index: 1, total: { vegetable: 0, boar: 1, cattle: 0, food: 2, space: 1 } },
    { index: 2, total: { vegetable: 0, boar: 0, cattle: 1, food: 1, space: 2 } },
  ])('positive: with three food on Traveling Players purchase $index moves its price to the space', ({ index, total }) => {
    expect(buy(index, 3)).toEqual(total)
  })

  it('negative: with one food the cattle is not offered, and declining is the last option', () => {
    expect(buy(2, 1)).toEqual({ vegetable: 0, boar: 0, cattle: 0, food: 1, space: 0 })
  })

  it('negative: another space offers nothing', () => {
    expect(offersCard(use(cardSession({ players: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      player.resources.food = 2
    }), 'fishing'), CARD_ID)).toBe(false)
  })
})
