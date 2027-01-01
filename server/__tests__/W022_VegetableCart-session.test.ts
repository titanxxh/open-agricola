import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, offeredTiles, pickTiles, restored,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W022_VegetableCart'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W022 Vegetable Cart: %s', (_name, options) => {
  const farm = (configure: (player: PlayerState) => void = () => {}, round = 4) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.fields = [field(0, 1, 'vegetable', 2), field(0, 2, 'vegetable', 3), field(0, 3, 'vegetable', 1), field(0, 4, 'grain', 3)]
    configure(player)
    enterHarvestRound(state, round)
  }, options)
  const left = (session: ReturnType<typeof farm>) => farmer(session).fields.map(({ stacks }) => stacks[0]?.remaining ?? 0)

  it.each([
    ['both fields', [at(0, 1), at(0, 2)], [0, 1, 0, 2], 5],
    ['1 field', [at(0, 2)], [1, 1, 0, 2], 4],
  ])('positive: harvests 2 vegetables from %s', (_case, tiles, remaining, vegetables) => {
    const session = farm()
    const offered = ok(session.performRoundEnd())
    expectOffer(offered, CARD_ID)
    expect(offeredTiles(accept(session, offered))).toEqual([at(0, 1), at(0, 2)])
    const copy = restored(session)
    for (const entry of [session, copy]) {
      answerHarvest(entry, pickTiles(entry, tiles))
      expect(left(entry)).toEqual(remaining)
      expect(farmer(entry).resources).toMatchObject({ vegetable: vegetables, grain: 1 })
    }
  })

  it('negative: 1 vegetable from each field when declined, and no offer without 2 vegetables in a field', () => {
    const declined = farm()
    answerHarvest(declined, skip(declined, declined.performRoundEnd()))
    expect(left(declined)).toEqual([1, 2, 0, 2])
    const small = farm(player => { player.fields = [field(0, 1, 'vegetable', 1), field(0, 2, 'grain', 3)] })
    expect(JSON.stringify(ok(small.performRoundEnd()).interaction)).not.toContain(CARD_ID)
    expect(farmer(small).resources).toMatchObject({ vegetable: 1, grain: 1 })
  })

  it('negative: the choice does not last until the next harvest', () => {
    const session = farm(player => { player.fields = [field(0, 1, 'vegetable', 5)] })
    accept(session, session.performRoundEnd())
    answerHarvest(session, pickTiles(session, [at(0, 1)]))
    expect(left(session)).toEqual([3])
    enterHarvestRound(session.state, 7)
    session.loadState(session.state)
    answerHarvest(session, skip(session, session.performRoundEnd()))
    expect(left(session)).toEqual([2])
  })

  it('needs 3 canal tokens to be played', () => {
    const shop = (count: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.canals = ['H-1-4', 'V-0-4', 'H-0-4'].slice(0, count)
    }, options)
    expect([3, 2].map(count => canPlayFromHand(shop(count), CARD_ID))).toEqual([true, false])
  })
})
