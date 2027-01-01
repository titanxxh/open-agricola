import { afterEach, describe, expect, it } from 'vitest'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, cutTrees, disposeIrrigationSessions, expectOffer, expectTurnEnd, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, skip } from './_helpers/single-card-session'

const CARD_ID = 'W096_LargeScaleHarvest'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W096 Large-Scale Harvest: %s', (_name, options) => {
  const orchard = (usage: number) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.cardStates[CARD_ID] = { counters: { usage } }
    player.fruitTrees = [tree(0, 1), tree(0, 2), tree(0, 3), tree(1, 3), tree(1, 2)]
  }, options)
  const left = (session: ReturnType<typeof orchard>) => farmer(session).cardStates[CARD_ID]?.counters?.usage

  it('positive: gets 3 counters when played', () => {
    const session = irrigationGame((_state, player) => { player.minorHand = [CARD_ID, '__test_placeholder__']; player.resources.clay = 1 }, options)
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(left(session)).toBe(3)
  })

  it.each([[2], [3]])('positive: cutting %i trees at the same time gives 1 point for 1 counter', count => {
    const session = orchard(3)
    const offered = cutTrees(session, [at(0, 1), at(0, 2), at(0, 3)].slice(0, count))
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      expect([bonusScore(accept(entry, entry.getState()), CARD_ID), left(entry)]).toEqual([1, 2])
      const again = accept(entry, cutTrees(entry, [at(1, 3), at(1, 2)]))
      expect([bonusScore(again, CARD_ID), left(entry)]).toEqual([2, 1])
    }
  })

  it('negative: keeps the counter when declined', () => {
    const session = orchard(3)
    expect(bonusScore(skip(session, cutTrees(session, [at(0, 1), at(0, 2)])), CARD_ID)).toBe(0)
    expect(left(session)).toBe(3)
  })

  it('negative: nothing for 2 separate cuts or without a counter', () => {
    const single = orchard(3)
    cutTrees(single, [at(0, 1)])
    expect(bonusScore(cutTrees(single, [at(0, 2)]), CARD_ID)).toBe(0)
    expect(left(single)).toBe(3)
    const empty = orchard(0)
    expect(bonusScore(cutTrees(empty, [at(0, 1), at(0, 2)]), CARD_ID)).toBe(0)
  })
})
