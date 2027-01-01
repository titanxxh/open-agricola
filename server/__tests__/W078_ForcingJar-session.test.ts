import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession } from '../game/authoritative-session'
import type { FruitTree, PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants, moorOptions, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectReactions, farmer, irrigationGame, manualOrderGame, offeredTiles, pickTiles, react,
  restored, tree, treeLevels,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W078_ForcingJar'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W078 Forcing Jar: %s', (_name, options) => {
  const jar = (trees: FruitTree[], usage = 3, configure: (player: PlayerState) => void = () => {}, create = irrigationGame) =>
    create((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.cardStates[CARD_ID] = { counters: { usage } }
      player.fruitTrees = trees
      configure(player)
      enterHarvestRound(state, 2)
    }, options)
  const tokens = (session: GameSession) => farmer(session).cardStates[CARD_ID]?.counters?.usage

  it('positive: returns 1 token at the start of a work phase to grow a chosen tree by 2 levels', () => {
    const session = jar([tree(0, 2, 1), tree(0, 3, 2)])
    const offered = ok(session.performRoundEnd())
    expect(session.state.round).toBe(3)
    expectOffer(offered, CARD_ID)
    expect(JSON.stringify(waiting(offered).request.options![0])).toContain('"unit":"fruitTree","actionNameKey":"actions.grow-fruit-trees.name","resourcesPaid":{},"max":1')
    expect(offeredTiles(accept(session, offered))).toEqual([at(0, 2), at(0, 3)])
    expect(session.commitSelectionChoice(0, { positions: [at(0, 2), at(0, 3)] }).ok).toBe(false)
    expect(pickTiles(session, [at(0, 2)]).interaction.stateId).toBe('idle')
    expect(treeLevels(session)).toEqual([3, 2])
    expect(tokens(session)).toBe(2)
    expect(farmer(session).resources.fruit).toBe(0)
  })

  it.each([[2, 4, 0], [3, 4, 1], [4, 4, 1]])('positive: a level-%i tree ends at level %i and yields %i fruit', (level, grown, fruit) => {
    const session = jar([tree(0, 2, level)])
    accept(session, session.performRoundEnd())
    expect(treeLevels(session)).toEqual([grown])
    expect(farmer(session).resources.fruit).toBe(fruit)
  })

  it('comes with 3 tokens and is offered until they are gone', () => {
    const session = irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      Object.assign(player.resources, { grain: 0, reed: 1, sheep: 1, boar: 1 })
      player.fruitTrees = [tree(0, 2, 1)]
      player.pastures = [{ id: 'pasture-1', tiles: [at(1, 4)], animalType: 'sheep', animalCount: 1 }]
    }, options)
    playFromHand(session, CARD_ID)
    expect(farmer(session).resources.reed).toBe(0)
    expect(session.getState().state.players[0]!.cardStates[CARD_ID]?.counters).toEqual({ usage: 3 })

    const last = jar([tree(0, 2, 1)], 1)
    accept(last, last.performRoundEnd())
    expect(tokens(last)).toBe(0)
    enterHarvestRound(last.state, 3)
    last.loadState(last.state)
    expect(ok(last.performRoundEnd()).interaction.stateId).toBe('idle')
    expect(treeLevels(last)).toEqual([3])
  })

  it('continues in a restored session, and undo gives the token back', () => {
    const session = jar([tree(0, 2, 1), tree(0, 3, 1)])
    accept(session, session.performRoundEnd())
    const copy = restored(session)
    pickTiles(copy, [at(0, 3)])
    expect([treeLevels(copy), tokens(copy)]).toEqual([[1, 3], 2])
    expectOffer(ok(session.undoStep(0)), CARD_ID)
    expect([treeLevels(session), tokens(session)]).toEqual([[1, 1], 3])
  })

  it('shares its window with H159_Weaver', () => {
    const session = jar([tree(0, 2, 1)], 3, player => {
      player.occupationPlayed = ['H159_Weaver']
      player.resources.sheep = 2
      player.pastures = [{ id: 'pasture-1', tiles: [at(1, 4)], animalType: 'sheep', animalCount: 2 }]
    }, manualOrderGame)
    const offered = ok(session.performRoundEnd())
    expectReactions(offered, [CARD_ID, 'H159_Weaver'])
    const next = accept(session, react(session, offered, CARD_ID))
    expect(treeLevels(session)).toEqual([3])
    expect(next.interaction.stateId).toBe('idle')
  })

  it('negative: nothing when declined, without a tree, without a token or with the card in the hand', () => {
    const declined = jar([tree(0, 2, 1)])
    expect(skip(declined, declined.performRoundEnd()).interaction.stateId).toBe('idle')
    expect([treeLevels(declined), tokens(declined)]).toEqual([[1], 3])

    for (const session of [
      jar([]), jar([tree(0, 2, 1)], 0),
      jar([tree(0, 2, 1)], 3, player => { player.minorPlayed = []; player.minorHand = [CARD_ID] }),
    ]) expect(ok(session.performRoundEnd()).interaction.stateId).toBe('idle')
  })

  it('needs 2 types of animals and 1 grain or 1 reed', () => {
    const offered = (goods: Record<string, number>) => {
      const session = irrigationGame((_state, player) => {
        player.minorHand = [CARD_ID, '__test_placeholder__']
        Object.assign(player.resources, goods)
        player.pastures = [{ id: 'pasture-1', tiles: [at(0, 4), at(1, 4)], animalType: 'sheep', animalCount: goods.sheep ?? 0 }]
      }, options)
      return JSON.stringify(session.takeAction(0, 'meeting-place').interaction).includes(CARD_ID)
    }
    expect(offered({ sheep: 1, boar: 1, grain: 1 })).toBe(true)
    expect(offered({ sheep: 1, cattle: 1, reed: 1 })).toBe(true)
    expect(offered({ sheep: 2, grain: 1 })).toBe(false)
    expect(offered({ sheep: 1, boar: 1 })).toBe(false)
    if (options === moorOptions) expect(offered({ sheep: 1, horse: 1, grain: 1 })).toBe(true)
  })

  it('offers both payments', () => {
    const session = irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      Object.assign(player.resources, { sheep: 1, boar: 1, grain: 1, reed: 1 })
      player.pastures = [{ id: 'pasture-1', tiles: [at(1, 4)], animalType: 'sheep', animalCount: 1 }]
    }, options)
    const menu = waiting(ok(session.takeAction(0, 'meeting-place')))
    const response = ok(session.resolveChoice(0, menu.request.options![0]!.value))
    expect(waiting(response).promptKey).toBe('prompt.selectPayment')
    const paid = waiting(response).request.options!.flatMap(({ effectPreview }) => effectPreview?.kind === 'payment'
      ? [Object.entries(effectPreview.resourcesPaid ?? {}).filter(([, amount]) => amount).map(([key]) => key).join()] : [])
    expect(paid.toSorted()).toEqual(['grain', 'reed'])
  })
})
