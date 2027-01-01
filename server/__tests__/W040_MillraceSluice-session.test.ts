import { afterEach, describe, expect, it } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import { at, disposeIrrigationSessions, goodsFrom, irrigationGame } from './_helpers/irrigation-card-session'

const CARD_ID = 'W040_MillraceSluice'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W040 Millrace Sluice: %s', (_name, options) => {
  const harvest = (configure: (state: GameState) => void, round = 4) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      configure(state)
      enterHarvestRound(state, round)
    }, options)
    answerHarvest(session)
    return goodsFrom(session, CARD_ID)
  }

  it.each([3, 4])('positive: gives 1 grain with a mill of level %i', level => {
    expect(harvest(state => ownMill(state, 0, 'Pug', 'clay-pit', { level }))).toEqual([{ grain: 1 }])
  })

  it('positive: gives exactly 1 grain with 2 such mills', () => {
    expect(harvest(state => {
      ownMill(state, 0, 'Pug', 'clay-pit', { level: 3 })
      ownMill(state, 0, 'Fiber', 'reed-bank', { level: 3, tile: at(1, 4) })
      state.players[0]!.canals!.push('H-2-4', 'V-1-4')
    })).toEqual([{ grain: 1 }])
  })

  it('negative: nothing with a mill of level 2, without a mill, for the mill of another player or without a harvest', () => {
    expect(harvest(state => ownMill(state, 0, 'Pug', 'clay-pit', { level: 2 }))).toEqual([])
    expect(harvest(state => { state.players[0]!.canals = ['H-1-4', 'V-0-4'] })).toEqual([])
    expect(harvest(state => ownMill(state, 1, 'Pug', 'clay-pit', { level: 3 }))).toEqual([])
    expect(harvest(state => ownMill(state, 0, 'Pug', 'clay-pit', { level: 3 }), 3)).toEqual([])
  })
})
