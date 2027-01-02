import { afterEach, describe, expect, it } from 'vitest'
import type { FruitTree } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants, moorOptions } from './_helpers/irrigation-fixtures'
import {
  at, cutTrees, disposeIrrigationSessions, expectOffer, farmer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W053_NightHarvest'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W053 Night Harvest: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], ...cards: string[]) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID, ...cards]
    player.fruitTrees = trees
    enterHarvestRound(state)
  }, options)
  const grantCut = (phase: 'onStartHarvestFieldPhase' | 'onStartHarvest') => {
    const id = 'C049_BeerStall'
    return loadTestCardImpls(orchard([tree(0, 1, 4), tree(0, 2, 4)], id), {
      [id]: { effect: { id, [phase]: () => ({
        type: 'leaf', sourceCard: id, actionId: 'cut-fruit-trees',
        actionContext: { allowedTiles: [at(0, 1)], autoResolveSingleSelection: true },
      }) } },
    })
  }

  it('positive: a single cut of several full trees gives one fruit, including a tree just grown to level four', () => {
    const session = orchard([tree(0, 3, 4), tree(0, 4, 3)])
    ok(session.performRoundEnd())
    expect(farmer(session).fruitTrees).toEqual([tree(0, 3, 4), tree(0, 4, 4)])
    answerHarvest(session, cutTrees(session, [at(0, 3), at(0, 4)]))
    expect(farmer(session).resources).toMatchObject({ wood: 8, fruit: 1 })
  })

  it('positive: one reward for separate cuts, also after restore, and a new reward at the next harvest', () => {
    const session = orchard([tree(0, 1, 4), tree(0, 2, 4), tree(0, 3, 4)])
    ok(session.performRoundEnd())
    cutTrees(session, [at(0, 1)])
    expect(farmer(session).resources).toMatchObject({ wood: 4, fruit: 1 })
    for (const entry of [restored(session), session]) {
      answerHarvest(entry, cutTrees(entry, [at(0, 2)]))
      expect(farmer(entry).resources).toMatchObject({ wood: 8, fruit: 1 })
      enterHarvestRound(entry.state, 7)
      entry.loadState(entry.state)
      ok(entry.performRoundEnd())
      answerHarvest(entry, cutTrees(entry, [at(0, 3)]))
      expect(farmer(entry).resources).toMatchObject({ wood: 12, fruit: 2 })
    }
  })

  it('positive: a full tree cut before reaping counts, and the ordinary cutting window cannot pay again', () => {
    const session = grantCut('onStartHarvestFieldPhase')
    ok(session.performRoundEnd())
    expect(farmer(session).resources).toMatchObject({ wood: 4, fruit: 1 })
    answerHarvest(session, cutTrees(session, [at(0, 2)]))
    expect(farmer(session).resources).toMatchObject({ wood: 8, fruit: 1 })
  })

  it('positive: W116 makes a level-three tree count as level four', () => {
    const session = orchard([tree(0, 2, 3)], 'W116_PlumOrchard')
    ok(session.performRoundEnd())
    answerHarvest(session, cutTrees(session, [at(0, 2)]))
    expect(farmer(session).resources).toMatchObject({ wood: 3, fruit: 1 })
  })

  it('negative: cutting a smaller tree, cutting at work or another player cutting gives no fruit', () => {
    const small = orchard([tree(0, 2, 3)])
    ok(small.performRoundEnd())
    answerHarvest(small, cutTrees(small, [at(0, 2)]))
    expect(farmer(small).resources).toMatchObject({ wood: 3, fruit: 0 })

    const work = irrigationGame((state, player) => {
      state.round = 4
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = [tree(0, 3, 4)]
    }, options)
    cutTrees(work, [at(0, 3)])
    expect(farmer(work).resources).toMatchObject({ wood: 4, fruit: 0 })

    const other = orchard([])
    farmer(other, 1).fruitTrees = [tree(0, 2, 4)]
    ok(other.performRoundEnd())
    answerHarvest(other, cutTrees(other, [at(0, 2)], 1))
    expect([0, 1].map(seat => farmer(other, seat).resources.fruit)).toEqual([0, 0])
  })

  it('negative: neither the start nor the end of the harvest belongs to the field phase', () => {
    const early = grantCut('onStartHarvest')
    answerHarvest(early)
    expect(farmer(early).resources).toMatchObject({ wood: 4, fruit: 0 })

    const late = orchard([tree(0, 2, 4)], 'W075_PruningShears')
    let response = ok(late.performRoundEnd())
    while (response.interaction.stateId === 'wait' && response.interaction.sourceCard !== 'W075_PruningShears') {
      const { request, playerIndex } = response.interaction
      if (request.kind === 'heating') response = ok(late.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] }))
      else if (request.kind === 'feed') response = ok(late.resolveChoice(playerIndex, 'confirm', { selections: [] }))
      else response = skip(late, response)
    }
    expectOffer(response, 'W075_PruningShears')
    answerHarvest(late, accept(late, response))
    expect(farmer(late).resources).toMatchObject({ wood: 4, fruit: 0 })
  })
})

it('negative: no fruit when cutting for firewood during heating', () => {
  const session = irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.resources.fuel = 0
    player.fruitTrees = [tree(0, 2, 4)]
    enterHarvestRound(state)
  }, moorOptions)
  expect(waiting(skip(session, session.performRoundEnd())).request.kind).toBe('heating')
  expect(waiting(cutTrees(session, [at(0, 2)])).request.kind).toBe('heating')
  expect(farmer(session).resources).toMatchObject({ wood: 4, fruit: 0 })
})
