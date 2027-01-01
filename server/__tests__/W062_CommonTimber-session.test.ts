import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectOffer, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, settle, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W062_CommonTimber'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W062 Common Timber: %s', (_name, options) => {
  const shop = (playerCount = 2, full = false) => irrigationGame((state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    const left = state.players[1]!
    if (full) left.canals = getCanalEdgesInReach(left, 40)
  }, { ...options, playerCount })
  const play = (session: ReturnType<typeof shop>) => settle(session, playFromHand(session, CARD_ID))

  it.each([2, 3])('positive: gives 3 wood, and the player to the left of %i may build 1 free canal', playerCount => {
    const session = shop(playerCount)
    const mine = changedGoods(session)
    const theirs = changedGoods(session, 1)
    const offered = play(session)
    expect(mine()).toEqual({ food: -1, wood: 3 })
    expectOffer(offered, CARD_ID)
    expect(waiting(offered).playerIndex).toBe(1)
    const copy = restored(session)
    for (const entry of [copy, session]) {
      accept(entry, entry.getState())
      expect(entry.commitSelectionChoice(1, { edges: ['H-1-4', 'V-0-4'] }).ok).toBe(false)
      expectTurnEnd(settle(entry, entry.commitSelectionChoice(1, { edges: ['H-1-4'] })))
      expect(entry.state.players.map(({ canals }) => canals)).toEqual(entry.state.players.map((_player, seat) => seat === 1 ? ['H-1-4'] : []))
    }
    expect(theirs()).toEqual({})
    expect(farmer(session, 1).minorHand).toContain(CARD_ID)
  })

  it('negative: the left player can decline, and gets no offer without a place for a canal', () => {
    const declined = shop()
    expectTurnEnd(skip(declined, play(declined)))
    expect(declined.state.players.map(({ canals }) => canals)).toEqual([[], []])
    const session = shop(2, true)
    const before = farmer(session, 1).canals
    expectTurnEnd(play(session))
    expect(farmer(session, 1).canals).toEqual(before)
    expect(farmer(session).resources.wood).toBe(3)
  })
})
