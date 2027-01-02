import { afterEach, describe, expect, it } from 'vitest'
import { answerHarvest, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, disposeIrrigationSessions, expectOffer, farmer, goodsFrom, irrigationGame, pickTiles, restored, tree,
} from './_helpers/irrigation-card-session'
import { accept, field, ok } from './_helpers/single-card-session'

const CARD_ID = 'W036_FellingAxe'
const JAR = 'W078_ForcingJar'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W036 Felling Axe: %s', (_name, options) => {
  it('positive: pays one stone, then gets wood per fruit including doubled yields, excluding the field and the other player', () => {
    const game = (stone: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.resources.stone = stone
    }, options)
    expect(canPlayFromHand(game(0), CARD_ID)).toBe(false)
    const session = game(1)
    playFromHand(session, CARD_ID)
    const owner = farmer(session)
    expect(owner.resources.stone).toBe(0)
    owner.minorPlayed.push('W044_SpringBlossom')
    owner.fruitTrees = [tree(0, 4, 4), tree(1, 4, 4)]
    owner.fields = [{ ...at(1, 3), stacks: [{ kind: 'fruit', remaining: 2 }] }]
    farmer(session, 1).fruitTrees = [tree(0, 4, 4)]
    enterHarvestRound(session.state)
    session.loadState(session.state)
    answerHarvest(session)
    expect(farmer(session).resources).toMatchObject({ fruit: 5, wood: 4 })
    expect(farmer(session, 1).resources).toMatchObject({ fruit: 1, wood: 0 })
    expect(goodsFrom(session, CARD_ID)).toEqual([{ wood: 4 }])
    expect(session.state.events).toContainEqual(expect.objectContaining({
      type: 'resource.moved', reason: 'reap', yieldSource: 'fruitTree', resources: { fruit: 4 },
    }))
  })

  it('positive: a private field phase also yields wood', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = [CARD_ID]
      player.minorHand = ['E025_BumperCrop']
      player.fruitTrees = [tree(0, 4, 4)]
      player.fields = [field(1, 4, 'grain'), field(2, 4, 'grain')]
    }, options)
    playFromHand(session, 'E025_BumperCrop')
    expect(farmer(session).resources).toMatchObject({ fruit: 1, wood: 1, grain: 2 })
  })

  it('positive: fruit forced by W078 keeps both the tree and the card as sources across restore and undo', () => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID, JAR]
      player.cardStates[JAR] = { counters: { usage: 1 } }
      player.fruitTrees = [tree(0, 2, 2), tree(0, 3, 4)]
      enterHarvestRound(state, 2)
    }, options)
    accept(session, ok(session.performRoundEnd()))
    const copy = restored(session)
    expectOffer(ok(session.undoStep(0)), JAR)
    expect(farmer(session).resources).toMatchObject({ fruit: 0, wood: 0 })
    expect(farmer(session).cardStates[JAR]?.counters?.usage).toBe(1)
    accept(session, session.getState())
    const noFruit = restored(session)
    pickTiles(noFruit, [at(0, 2)])
    expect(farmer(noFruit).resources).toMatchObject({ fruit: 0, wood: 0 })
    for (const entry of [copy, session]) {
      expect(pickTiles(entry, [at(0, 3)]).interaction.stateId).toBe('idle')
      expect(farmer(entry).resources).toMatchObject({ fruit: 1, wood: 1 })
      expect(goodsFrom(entry, CARD_ID)).toEqual([{ wood: 1 }])
      expect(entry.state.events).toContainEqual(expect.objectContaining({
        type: 'resource.moved', reason: 'cardEffect', sourceCardId: JAR, yieldSource: 'fruitTree', resources: { fruit: 1 },
      }))
    }
  })

  it('negative: no wood for a card that counts full trees, for a fruit field, or for another player’s trees', () => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.minorHand = ['W112_EarlyHarvest']
      player.fruitTrees = [tree(0, 2, 4)]
      player.fields = [{ ...at(0, 4), stacks: [{ kind: 'fruit', remaining: 1 }] }]
      state.players[1]!.fruitTrees = [tree(1, 4, 4)]
    }, options)
    playFromHand(session, 'W112_EarlyHarvest')
    expect(farmer(session).resources).toMatchObject({ fruit: 1, wood: 0 })
    enterHarvestRound(session.state)
    session.loadState(session.state)
    answerHarvest(session)
    expect(farmer(session).resources).toMatchObject({ fruit: 2, wood: 0 })
    expect(farmer(session, 1).resources).toMatchObject({ fruit: 1, wood: 0 })
    expect(goodsFrom(session, CARD_ID)).toEqual([])
  })
})
