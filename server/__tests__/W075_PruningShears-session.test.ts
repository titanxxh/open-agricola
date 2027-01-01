import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { answerHarvest, enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectReactions, farmer, irrigationGame, manualOrderGame, offeredTiles, pickTiles, react,
  restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W075_PruningShears'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W075 Pruning Shears: %s', (_name, options) => {
  const orchard = (trees: FruitTree[], configure: (player: PlayerState) => void = () => {}, round = 4, create = irrigationGame) =>
    create((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.fruitTrees = trees
      configure(player)
      enterHarvestRound(state, round)
    }, options)
  const next = (session: GameSession, response: SessionResponse): SessionResponse => {
    const { playerIndex, request } = waiting(response)
    if (request.kind === 'feed') return ok(session.resolveChoice(playerIndex, 'confirm', { selections: [] }))
    if (request.kind === 'heating') return ok(session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] }))
    return ok(session.resolveChoice(playerIndex, '__skip__'))
  }
  const toHarvestEnd = (session: GameSession): SessionResponse => {
    let response = ok(session.performRoundEnd())
    for (let step = 0; step < 12 && response.interaction.stateId === 'wait' && response.interaction.sourceCard !== CARD_ID; step += 1) {
      response = next(session, response)
    }
    return response
  }

  it('positive: cuts 1 chosen tree at the end of the harvest and plants there again for 1 wood', () => {
    const session = orchard([tree(0, 1, 2), tree(0, 2, 3)])
    const offered = toHarvestEnd(session)
    expectOffer(offered, CARD_ID)
    expect(session.state.players.every(({ resources }) => resources.food < 20)).toBe(true)
    const choosing = accept(session, offered)
    expect(offeredTiles(choosing)).toEqual([at(0, 1), at(0, 2)])
    expect(session.commitSelectionChoice(0, { positions: [at(0, 1), at(0, 2)] }).ok).toBe(false)
    const replant = pickTiles(session, [at(0, 2)])
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 1, 2)], resources: { wood: 3 } })
    expectOffer(replant, CARD_ID)
    answerHarvest(session, accept(session, replant))
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 1, 2), tree(0, 2, 1)], resources: { wood: 2 } })
    expect(session.state.round).toBe(5)
  })

  it('positive: takes the only tree without a question, and the player can leave the space empty', () => {
    const session = orchard([tree(0, 2, 1)])
    const replant = accept(session, toHarvestEnd(session))
    expectOffer(replant, CARD_ID)
    answerHarvest(session, skip(session, replant))
    expect(farmer(session)).toMatchObject({ fruitTrees: [], resources: { wood: 1 } })
  })

  it('continues in a restored session, and undo offers the card again', () => {
    const session = orchard([tree(0, 2, 2)])
    const replant = accept(session, toHarvestEnd(session))
    const copy = restored(session)
    answerHarvest(copy, accept(copy, copy.getState()))
    expect(farmer(copy)).toMatchObject({ fruitTrees: [tree(0, 2, 1)], resources: { wood: 1 } })

    expect(waiting(replant).allowedCommands).toContain('undoStep')
    expectOffer(ok(session.undoStep(0)), CARD_ID)
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 2, 2)], resources: { wood: 0 } })
  })

  it('shares the window of the cut with W025_GraftingKnife; one new tree fills the space', () => {
    const start = () => {
      const session = orchard([tree(0, 2, 4)], player => {
        player.minorPlayed = [CARD_ID, 'W025_GraftingKnife']
        player.resources.fruit = 1
      }, 4, manualOrderGame)
      const offered = accept(session, toHarvestEnd(session))
      expectReactions(offered, [CARD_ID, 'W025_GraftingKnife'])
      return { session, offered }
    }
    const shears = start()
    answerHarvest(shears.session, accept(shears.session, react(shears.session, shears.offered, CARD_ID)))
    expect(farmer(shears.session)).toMatchObject({ fruitTrees: [tree(0, 2, 1)], resources: { wood: 3, fruit: 1 } })

    const knife = start()
    answerHarvest(knife.session, accept(knife.session, react(knife.session, knife.offered, 'W025_GraftingKnife')))
    expect(farmer(knife.session)).toMatchObject({ fruitTrees: [tree(0, 2, 1)], resources: { wood: 4, fruit: 0 } })
  })

  it('negative: an ordinary cut earlier in the harvest brings no new tree', () => {
    const session = orchard([tree(0, 1, 2), tree(0, 2, 3)])
    ok(session.performRoundEnd())
    ok(session.takeAnytimeAction(0, 'cut-fruit-trees'))
    const back = pickTiles(session, [at(0, 1)])
    expect(back.interaction.stateId === 'wait' && back.interaction.sourceCard).not.toBe(CARD_ID)
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 2, 3)], resources: { wood: 2 } })
    let response = back
    while (response.interaction.stateId === 'wait' && response.interaction.sourceCard !== CARD_ID) response = next(session, response)
    expectOffer(response, CARD_ID)
    answerHarvest(session, skip(session, response))
    expect(farmer(session).fruitTrees).toEqual([tree(0, 2, 3)])
  })

  it('negative: does not plant away from the other trees', () => {
    const session = orchard([tree(0, 1, 2), tree(2, 3, 1)])
    const after = accept(session, toHarvestEnd(session))
    answerHarvest(session, ok(session.commitSelectionChoice(0, { positions: [at(2, 3)] })))
    expect(offeredTiles(after)).toHaveLength(2)
    expect(farmer(session)).toMatchObject({ fruitTrees: [tree(0, 1, 2)], resources: { wood: 1 } })
  })

  it('negative: nothing without a tree, in a round without a harvest or with the card in the hand', () => {
    for (const session of [
      orchard([]),
      orchard([tree(0, 2)], () => {}, 3),
      orchard([tree(0, 2)], player => { player.minorPlayed = []; player.minorHand = [CARD_ID] }),
    ]) {
      const trees = farmer(session).fruitTrees!.length
      expect(toHarvestEnd(session).interaction.stateId).toBe('idle')
      expect(farmer(session).fruitTrees).toHaveLength(trees)
    }
  })
})
