import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, feedingOf, goodsOf, graze, ok, turnIntoFood } from './_helpers/single-card-session'

const CARD_ID = 'F047_SausageGrinder'
afterEach(disposeCardSessions)

describe('F047 Sausage Grinder', () => {
  const setup = (configure: Parameters<typeof cardSession>[1]) => cardSession({ round: 4 }, (player, state) => {
    player.minorPlayed = [CARD_ID]
    player.improvements = ['Major_Fireplace1']
    configure(player, state)
  })

  it('positive: two sheep turned into food give two additional food', () => {
    const response = turnIntoFood(setup(player => graze(player, 'sheep', 2)), { sheep: 2 })
    expect(goodsOf(response)).toMatchObject({ sheep: 0, food: 6 })
  })

  it('positive: also applies to an animal cooked in the feeding phase', () => {
    const session = setup(player => {
      graze(player, 'sheep', 1)
      player.resources.food = 10
    })
    feedingOf(session)
    const response = ok(session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: 'Major_Fireplace1', exchangeIndex: 0, count: 1, sourceName: 'Fireplace' }],
    }))
    expect(goodsOf(response)).toMatchObject({ sheep: 0, food: 10 - 4 + 2 + 1 })
  })

  it('negative: vegetables, and an opponent\'s animals, give nothing', () => {
    expect(goodsOf(turnIntoFood(setup(player => { player.resources.vegetable = 1 }), { vegetable: 1 })).food).toBe(2)

    const opponent = turnIntoFood(setup((_player, state) => {
      state.currentPlayerIndex = 1
      state.players[1]!.improvements = ['Major_Fireplace2']
      graze(state.players[1]!, 'boar', 1)
    }), { boar: 1 }, 1)
    expect([0, 1].map(seat => goodsOf(opponent, seat).food)).toEqual([0, 2])
  })
})
