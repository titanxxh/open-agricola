import { afterEach, describe, expect, it } from 'vitest'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectReactions, farmer, irrigationGame, manualOrderGame, offeredTiles, pickTiles, react,
  restored, tree, treeLevels,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W104_TreeCare'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W104 Tree Care: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], food = 20, configure: (player: PlayerState) => void = () => {}, round = 4, create = irrigationGame) =>
    create((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = trees
      player.resources.food = food
      configure(player)
      enterHarvestRound(state, round)
    }, options)
  const dry = [tree(0, 1, 1), tree(0, 2, 4), tree(0, 3, 2), tree(1, 3, 3), tree(1, 2, 1)]

  it('positive: grows 1 to 3 trees that are not fully grown, for 1 food each', () => {
    const session = orchard(dry)
    const offered = ok(session.performRoundEnd())
    expectOffer(offered, CARD_ID)
    expect(waiting(offered).request.options![0]!.effectPreview).toMatchObject({ kind: 'unitCost', unit: 'fruitTree', resourcesPaid: { food: 1 }, max: 3 })
    const choosing = accept(session, offered)
    expect(offeredTiles(choosing)).toEqual([at(0, 1), at(0, 3), at(1, 3), at(1, 2)])
    expect(waiting(choosing).request).toMatchObject({ selection: { minSelections: 1, maxSelections: 3 } })
    expect(session.commitSelectionChoice(0, { positions: [at(0, 1), at(0, 3), at(1, 3), at(1, 2)] }).ok).toBe(false)
    expect(session.commitSelectionChoice(0, { positions: [at(0, 2)] }).ok).toBe(false)
    pickTiles(session, [at(0, 1), at(1, 3)])
    expect(treeLevels(session)).toEqual([2, 4, 2, 4, 1])
    expect(farmer(session).resources).toMatchObject({ food: 18, fruit: 0 })
  })

  it('positive: comes before the trees grow by water', () => {
    const session = orchard([tree(0, 4, 3)])
    accept(session, session.performRoundEnd())
    expect(treeLevels(session)).toEqual([4])
    expect(farmer(session).resources).toMatchObject({ food: 19, fruit: 1 })
  })

  it('positive: offers no more trees than the food pays', () => {
    const session = orchard(dry, 2)
    expect(waiting(accept(session, session.performRoundEnd())).request).toMatchObject({ selection: { maxSelections: 2 } })
  })

  it('continues in a restored session, and undo offers the card again', () => {
    const session = orchard(dry)
    accept(session, session.performRoundEnd())
    const copy = restored(session)
    pickTiles(copy, [at(1, 2)])
    expect(treeLevels(copy)).toEqual([1, 4, 2, 3, 2])
    expectOffer(ok(session.undoStep(0)), CARD_ID)
    expect(farmer(session).resources.food).toBe(20)
  })

  it('shares its window with B061_ThreeFieldRotation, which can pay for it', () => {
    const session = orchard([tree(0, 1, 1)], 0, player => {
      player.minorPlayed = [CARD_ID, 'B061_ThreeFieldRotation']
      player.fields = [field(0, 3, 'grain', 1), field(0, 4, 'vegetable', 1), field(1, 4)]
    }, 4, manualOrderGame)
    const offered = ok(session.performRoundEnd())
    expectReactions(offered, [CARD_ID, 'B061_ThreeFieldRotation'])
    expect(waiting(offered).request.options?.find(({ sourceCard }) => sourceCard === CARD_ID)?.disabled).toBe(true)
    accept(session, react(session, offered, 'B061_ThreeFieldRotation'))
    expect(treeLevels(session)).toEqual([2])
  })

  it('negative: nothing when declined, for full trees, without food, outside a harvest or in the hand', () => {
    const declined = orchard([tree(0, 2, 1)])
    answerHarvest(declined, skip(declined, declined.performRoundEnd()))
    expect(treeLevels(declined)).toEqual([1])

    for (const session of [
      orchard([tree(0, 2, 4)]), orchard([]), orchard([tree(0, 2, 1)], 0), orchard([tree(0, 2, 1)], 20, () => {}, 3),
      orchard([tree(0, 2, 1)], 20, player => { player.minorPlayed = []; player.minorHand = [CARD_ID] }),
      orchard([tree(0, 2, 3)], 20, player => { player.minorPlayed.push('W116_PlumOrchard') }),
    ]) {
      const levels = treeLevels(session)
      expect(JSON.stringify(ok(session.performRoundEnd()).interaction)).not.toContain(CARD_ID)
      expect(treeLevels(session)).toEqual(levels)
    }
  })

  it('needs 2 stables to be played', () => {
    const shop = (stables: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.stableTiles = [at(0, 4), at(1, 4)].slice(0, stables)
    }, options)
    expect(playFromHand(shop(2), CARD_ID).state.players[0]!.minorPlayed).toEqual([CARD_ID])
    expect(JSON.stringify(shop(1).takeAction(0, 'meeting-place').interaction)).not.toContain(CARD_ID)
  })
})
