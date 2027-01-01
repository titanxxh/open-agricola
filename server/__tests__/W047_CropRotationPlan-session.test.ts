import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import { disposeIrrigationSessions, irrigationGame, tree } from './_helpers/irrigation-card-session'
import { field } from './_helpers/single-card-session'

const CARD_ID = 'W047_CropRotationPlan'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W047 Crop Rotation Plan: %s', (_name, options) => {
  const harvest = (configure: (player: PlayerState) => void = () => {}, round = 4) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = [tree(0, 2, 4)]
      player.fields = [field(1, 2, 'grain', 1), field(1, 3, 'vegetable', 1)]
      configure(player)
      enterHarvestRound(state, round)
    }, options)
    return bonusScore(answerHarvest(session), CARD_ID)
  }

  it('positive: gives 1 point, also when the harvest takes the last crops', () => {
    expect(harvest()).toBe(1)
    expect(harvest(player => { player.fruitTrees!.push(tree(0, 3, 4)); player.fields.push(field(1, 4, 'grain', 3)) })).toBe(1)
  })

  it('positive: a level-3 tree counts with W116_PlumOrchard', () => {
    expect(harvest(player => { player.minorPlayed.push('W116_PlumOrchard'); player.fruitTrees = [tree(0, 2, 3)] })).toBe(1)
  })

  it.each<[string, (player: PlayerState) => void]>([
    ['a level-4 tree: level 3 grows too late', player => { player.fruitTrees = [tree(0, 4, 3)] }],
    ['a grain field', player => { player.fields = [field(1, 2), field(1, 3, 'vegetable', 1)] }],
    ['a vegetable field', player => { player.fields = [field(1, 2, 'grain', 1)] }],
    ['the card in front of the player', player => { player.minorPlayed = []; player.minorHand = [CARD_ID] }],
  ])('negative: nothing without %s', (_case, configure) => {
    expect(harvest(configure)).toBe(0)
  })

  it('negative: nothing in a round without a harvest', () => {
    expect(harvest(() => {}, 3)).toBe(0)
  })
})
