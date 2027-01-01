import { afterEach, describe, expect, it } from 'vitest'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, disposeIrrigationSessions, expectOffer, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, ok, settle, skip } from './_helpers/single-card-session'

const CARD_ID = 'W110_FruitStall'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W110 Fruit Stall: %s', (_name, options) => {
  const shop = (fruit: number) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    player.resources.fruit = fruit
    player.pastures = [{ id: 'p1', tiles: [at(0, 4)], animalType: null, animalCount: 0 }]
  }, options)
  const play = (session: ReturnType<typeof shop>) => settle(session, playFromHand(session, CARD_ID))

  it('positive: gives a sheep, sells a boar for 1 more fruit and passes to the left', () => {
    const session = shop(2)
    const gained = changedGoods(session)
    const offered = play(session)
    expect(gained()).toEqual({ fruit: -1, sheep: 1 })
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [copy, session]) {
      expectTurnEnd(accept(entry, entry.getState()))
      expect(farmer(entry).resources).toMatchObject({ fruit: 0, sheep: 1, boar: 1 })
      expect(farmer(entry, 1).minorHand).toContain(CARD_ID)
    }
    ok(session.undoAction())
    expect(farmer(session).resources).toMatchObject({ fruit: 2, sheep: 0, boar: 0 })
  })

  it('negative: no boar when declined or without a second fruit, and no play without fruit', () => {
    const declined = shop(2)
    expectTurnEnd(skip(declined, play(declined)))
    expect(farmer(declined).resources).toMatchObject({ fruit: 1, sheep: 1, boar: 0 })
    const poor = shop(1)
    expectTurnEnd(play(poor))
    expect(farmer(poor).resources).toMatchObject({ fruit: 0, sheep: 1, boar: 0 })
    expect(canPlayFromHand(shop(0), CARD_ID)).toBe(false)
  })
})
