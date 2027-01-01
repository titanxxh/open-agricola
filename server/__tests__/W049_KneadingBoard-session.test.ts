import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, goodsFrom, irrigationGame, tree } from './_helpers/irrigation-card-session'
import { field } from './_helpers/single-card-session'

const CARD_ID = 'W049_KneadingBoard'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W049 Kneading Board: %s', (_name, options) => {
  const harvest = (grain: number, fruit: number, configure: (player: PlayerState) => void = () => {}, round = 4) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { grain, fruit })
      configure(player)
      enterHarvestRound(state, round)
    }, options)
    answerHarvest(session)
    return goodsFrom(session, CARD_ID)
  }

  it('positive: gives 1 food for any amount of grain and fruit', () => {
    expect(harvest(1, 1)).toEqual([{ food: 1 }])
    expect(harvest(3, 4)).toEqual([{ food: 1 }])
  })

  it('positive: counts the goods of the same field phase', () => {
    expect(harvest(0, 0, player => {
      player.fields = [field(1, 2, 'grain', 1)]
      player.fruitTrees = [tree(0, 4, 4)]
    })).toEqual([{ food: 1 }])
  })

  it('negative: nothing without grain, without fruit or without a harvest', () => {
    expect(harvest(0, 2)).toEqual([])
    expect(harvest(2, 0)).toEqual([])
    expect(harvest(1, 1, () => {}, 3)).toEqual([])
  })
})
