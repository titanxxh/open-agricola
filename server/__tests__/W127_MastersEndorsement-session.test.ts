import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, emptyHand, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W127_MastersEndorsement'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)("W127 Master's Endorsement: %s", (_name, options) => {
  const endorsement = (hand: string[], configure: (state: GameState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.minorHand = hand
    configure(state)
  }, options)

  it('positive: a minor improvement from the hand for 1 point', () => {
    const session = endorsement(['A012_DrinkingTrough', 'A041_VegetableSlicer'])
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'fruit-seeds'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const hand = accept(entry, offered)
      expect(waiting(hand).request.options?.map(({ value }) => value)).toEqual(['min:A012_DrinkingTrough', 'min:A041_VegetableSlicer'])
      const end = pick(entry, ok(entry.resolveChoice(0, 'min:A012_DrinkingTrough')), { gained: { fruit: 1 } })
      expectTurnEnd(end)
      expect(farmer(entry)).toMatchObject({ minorHand: ['A041_VegetableSlicer'], resources: { fruit: 1 } })
      expect(bonusScore(end, CARD_ID)).toBe(1)
    })
  })

  it('negative: declining, an empty hand and another space discard nothing', () => {
    const declined = endorsement(['A012_DrinkingTrough'])
    const end = pick(declined, skip(declined, ok(declined.takeAction(0, 'fruit-seeds'))), { gained: { cider: 1 } })
    expectTurnEnd(end)
    expect(farmer(declined).minorHand).toEqual(['A012_DrinkingTrough'])
    expect(bonusScore(end, CARD_ID)).toBe(0)
    expect(offers(ok(emptyHand(endorsement(['A012_DrinkingTrough']), 'minorHand').takeAction(0, 'fruit-seeds'))).map(({ gained }) => gained)).toEqual([{ fruit: 1 }, { cider: 1 }])
    expectTurnEnd(ok(endorsement(['A012_DrinkingTrough']).takeAction(0, 'day-laborer')))
  })

  it('negative: another player gets no offer', () => {
    const session = endorsement(['A012_DrinkingTrough'], state => { state.currentPlayerIndex = 1 })
    expect(offers(ok(session.takeAction(1, 'fruit-seeds'))).map(({ gained }) => gained)).toEqual([{ fruit: 1 }, { cider: 1 }])
  })
})
