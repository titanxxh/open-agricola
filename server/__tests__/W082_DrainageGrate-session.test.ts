import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  buildCanals, changedGoods, disposeIrrigationSessions, expectReactions, expectTurnEnd, farmer, irrigationGame, manualOrderGame, react,
} from './_helpers/irrigation-card-session'
import { accept, field, ok } from './_helpers/single-card-session'

const CARD_ID = 'W082_DrainageGrate'
const EDGES = ['H-1-4', 'H-1-3', 'H-1-2', 'H-1-1']
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W082 Drainage Grate: %s', (_name, options) => {
  const rewardFor = (count: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => {
    const session = irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.resources.wood = count
      configure(state, player)
    }, options)
    const gained = changedGoods(session)
    buildCanals(session, EDGES.slice(0, count))
    const { food = 0, grain = 0 } = gained()
    return { food, grain }
  }

  it.each([[1, { food: 1, grain: 0 }], [2, { food: 0, grain: 1 }], [3, { food: 1, grain: 0 }]])(
    'positive: %i canals built at one time give the printed good', (count, reward) => {
      expect(rewardFor(count)).toEqual(reward)
    })

  it('positive: each time counts for itself', () => {
    const session = irrigationGame((_state, player) => {
      player.minorPlayed = ['W026_Ditch', CARD_ID]
      Object.assign(player.resources, { wood: 2, food: 1 })
    }, options)
    accept(session, buildCanals(session, EDGES.slice(0, 2)))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['H-1-2'] }))
    expect(farmer(session).resources).toMatchObject({ food: 1, grain: 1 })
    ok(session.undoAction())
    expect(farmer(session).resources).toMatchObject({ food: 1, grain: 0, wood: 2 })
  })

  it('shares its window with W064_Rushes', () => {
    const session = manualOrderGame((_state, player) => {
      player.minorPlayed = [CARD_ID, 'W064_Rushes']
      Object.assign(player.resources, { wood: 1, food: 0 })
      player.fields = [field(0, 4)]
    }, options)
    const offered = buildCanals(session, ['H-1-4'])
    expectReactions(offered, [CARD_ID, 'W064_Rushes'])
    expectTurnEnd(react(session, offered, CARD_ID))
    expect(farmer(session).resources).toMatchObject({ food: 1, reed: 1 })
  })

  it('negative: 4 canals, the card in the hand and the canals of another player give nothing', () => {
    expect(rewardFor(4, state => ownMill(state, 1, 'Drainage', 'irrigation'))).toEqual({ food: 0, grain: 0 })
    expect(rewardFor(1, (_state, player) => { player.minorPlayed = []; player.minorHand = [CARD_ID] })).toEqual({ food: 0, grain: 0 })
    expect(rewardFor(1, (state, player) => { player.minorPlayed = []; state.players[1]!.minorPlayed = [CARD_ID] })).toEqual({ food: 0, grain: 0 })
  })
})
