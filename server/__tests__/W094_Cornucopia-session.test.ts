import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, goodsFrom, irrigationGame, restored, workOn,
} from './_helpers/irrigation-card-session'
import { offers, ok, pick } from './_helpers/single-card-session'

const CARD_ID = 'W094_Cornucopia'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W094 Cornucopia: %s', (_name, options) => {
  const village = (round = 4, spaces = ['day-laborer', 'fishing'], configure: (state: GameState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    enterHarvestRound(state, round)
    workOn(state, 0, ...spaces)
    configure(state)
  }, options)

  it.each([[{ fruit: 1 }], [{ grain: 1 }]])('positive: gives 1 point and %o of the choice before the harvest', good => {
    const session = village()
    const offered = ok(session.performRoundEnd())
    expect(offers(offered).map(({ gained }) => gained)).toEqual([{ fruit: 1 }, { grain: 1 }])
    const copy = restored(session)
    for (const entry of [session, copy]) {
      const end = answerHarvest(entry, pick(entry, entry.getState(), { gained: good }))
      expect(bonusScore(end, CARD_ID)).toBe(1)
      expect(goodsFrom(entry, CARD_ID)).toEqual([good])
    }
  })

  it.each<[string, () => ReturnType<typeof village>]>([
    ['in a round without a harvest', () => village(5)],
    ['with only 1 of the spaces', () => village(4, ['fishing'])],
    ['with a person of another player', () => village(4, ['day-laborer'], state => workOn(state, 1, 'fishing'))],
  ])('negative: nothing %s', (_case, start) => {
    const session = start()
    expect(bonusScore(answerHarvest(session), CARD_ID)).toBe(0)
    expect(goodsFrom(session, CARD_ID)).toEqual([])
  })
})
