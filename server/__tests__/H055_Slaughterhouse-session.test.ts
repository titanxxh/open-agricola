import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, feedingOf, goodsOf, graze, ok, turnIntoFood, waiting } from './_helpers/single-card-session'

const CARD_ID = 'H055_Slaughterhouse'
afterEach(disposeCardSessions)

describe('H055 Slaughterhouse', () => {
  const setup = (seat: number, round = 1) => cardSession({ round }, (player, state) => {
    state.currentPlayerIndex = seat
    player.minorPlayed = [CARD_ID]
    player.improvements = ['Major_Fireplace1']
    state.players[1]!.improvements = ['Major_Fireplace2']
    for (const entry of state.players) graze(entry, 'sheep', 2)
    state.players[seat]!.resources.vegetable = 1
  })

  it('positive: another player turning two sheep into food gives exactly one food', () => {
    const response = turnIntoFood(setup(1), { sheep: 2 }, 1)
    expect([0, 1].map(seat => goodsOf(response, seat).food)).toEqual([1, 4])
  })

  it('positive: the owner feeds last although they are the starting player', () => {
    const session = setup(0, 4)
    for (const player of session.state.players) player.resources.food = 10
    expect(session.state.players[0]!.startPlayer).toBe(true)
    feedingOf(session, 1)
    const cooked = ok(session.resolveChoice(1, 'confirm', {
      selections: [{ sourceId: 'Major_Fireplace2', exchangeIndex: 0, count: 1, sourceName: 'Fireplace' }],
    }))
    expect(waiting(cooked)).toMatchObject({ playerIndex: 0, request: { kind: 'feed' } })
    expect(goodsOf(cooked).food).toBe(10 - 4 + 1)
  })

  it('negative: another player\'s vegetable, or the owner\'s own sheep, gives nothing', () => {
    expect(goodsOf(turnIntoFood(setup(1), { vegetable: 1 }, 1)).food).toBe(0)
    expect(goodsOf(turnIntoFood(setup(0), { sheep: 1 })).food).toBe(2)
  })
})
