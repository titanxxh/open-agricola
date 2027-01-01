import { afterEach, describe, expect, it } from 'vitest'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  canPlayFromHand, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W038_FruitSalad'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W038 Fruit Salad: %s', (_name, options) => {
  const kitchen = (fruit: number, food = 20, round = 4) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { fruit, food })
    enterHarvestRound(state, round)
  }, options)

  it('positive: turns exactly 1 fruit into 3 food, which can feed the family', () => {
    const session = kitchen(4, 1)
    const offered = ok(session.performRoundEnd())
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      answerHarvest(entry, accept(entry, entry.getState()))
      expect(farmer(entry).resources).toMatchObject({ fruit: 3, food: 0, begging: 0 })
    }
  })

  it('negative: nothing with 1 fruit, outside a harvest or when declined', () => {
    for (const session of [kitchen(1), kitchen(2, 20, 3)]) {
      expect(JSON.stringify(ok(session.performRoundEnd()).interaction)).not.toContain(CARD_ID)
    }
    const declined = kitchen(2)
    answerHarvest(declined, skip(declined, declined.performRoundEnd()))
    expect(farmer(declined).resources).toMatchObject({ fruit: 2, food: 16 })
  })

  it('needs 1 occupation to be played', () => {
    const shop = (occupations: string[]) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = occupations
    }, options)
    expect([['A114_Conjurer'], []].map(played => canPlayFromHand(shop(played), CARD_ID))).toEqual([true, false])
  })
})
