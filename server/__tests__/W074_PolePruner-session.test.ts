import { afterEach, describe, expect, it } from 'vitest'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip, storedOn } from './_helpers/single-card-session'

const CARD_ID = 'W074_PolePruner'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W074 Pole Pruner: %s', (_name, options) => {
  const orchard = (stored: number, cider: number, trees: FruitTree[] = [tree(0, 4, 4)], configure: (player: PlayerState) => void = () => {}, round = 4) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.cardStates[CARD_ID] = { counters: { cider: stored } }
      player.fruitTrees = trees
      player.resources.cider = cider
      configure(player)
      enterHarvestRound(state, round)
    }, options)
  const wood = (session: ReturnType<typeof orchard>) => farmer(session).resources.wood

  it('positive: places 1 cider at the start of the harvest and counts it in the same harvest', () => {
    const session = orchard(1, 2)
    const offered = ok(session.performRoundEnd())
    expectOffer(offered, CARD_ID)
    const copy = restored(session)
    for (const entry of [session, copy]) {
      const end = answerHarvest(entry, accept(entry, entry.getState()))
      expect(storedOn(end, CARD_ID, 'cider')).toBe(2)
      expect(farmer(entry).resources).toMatchObject({ cider: 1, wood: 2, fruit: 1 })
    }
  })

  it('positive: gives the wood of the stored cider when nothing is placed, once for 2 trees', () => {
    const session = orchard(2, 1, [tree(0, 4, 4), tree(1, 4, 4)])
    answerHarvest(session, skip(session, session.performRoundEnd()))
    expect(farmer(session).resources).toMatchObject({ cider: 1, wood: 2, fruit: 2 })
    const empty = orchard(3, 0)
    answerHarvest(empty)
    expect(wood(empty)).toBe(3)
  })

  it('negative: nothing without stored cider, without tree fruit or for fruit from a field', () => {
    const declined = orchard(0, 1)
    answerHarvest(declined, skip(declined, declined.performRoundEnd()))
    const small = orchard(2, 0, [tree(0, 4, 1)])
    answerHarvest(small)
    const bushes = orchard(2, 0, [], player => { player.fields = [{ ...field(1, 2), stacks: [{ kind: 'fruit', remaining: 2 }] }] })
    answerHarvest(bushes)
    expect(farmer(bushes).resources.fruit).toBe(1)
    expect([declined, small, bushes].map(wood)).toEqual([0, 0, 0])
  })

  it('negative: nothing for a field phase outside the harvest, which does not use up the card', () => {
    const session = irrigationGame((state, player) => {
      state.round = 4
      player.minorPlayed = [CARD_ID]
      player.minorHand = ['E025_BumperCrop', '__test_placeholder__']
      player.cardStates[CARD_ID] = { counters: { cider: 2 } }
      player.resources.cider = 0
      player.fruitTrees = [tree(0, 4, 4)]
      player.fields = [field(1, 2, 'grain', 1), field(1, 3, 'grain', 1)]
    }, options)
    playFromHand(session, 'E025_BumperCrop')
    expect(farmer(session).resources).toMatchObject({ fruit: 1, wood: 0 })
    enterHarvestRound(session.state)
    session.loadState(session.state)
    answerHarvest(session)
    expect(farmer(session).resources).toMatchObject({ fruit: 2, wood: 2 })
  })
})
