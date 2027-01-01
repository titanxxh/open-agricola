import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, changedGoods, cutTrees, disposeIrrigationSessions, exchangesBy, expectOffer, irrigationGame, restored, tree,
} from './_helpers/irrigation-card-session'
import { offers, pick, skip } from './_helpers/single-card-session'

const CARD_ID = 'W097_HardwoodTrade'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W097 Hardwood Trade: %s', (_name, options) => {
  const orchard = (levels: number[], configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.fruitTrees = levels.map((level, col) => tree(0, 1 + col, level))
    configure(player)
  }, options)
  const cut = (session: ReturnType<typeof orchard>, count: number) => cutTrees(session, [at(0, 1), at(0, 2), at(0, 3)].slice(0, count))

  it('positive: trades the 4 wood of 1 tree for any 2 different building resources', () => {
    const session = orchard([4, 4])
    const gained = changedGoods(session)
    const offered = cut(session, 1)
    expectOffer(offered, CARD_ID)
    expect(offers(offered).flatMap(({ paid, gained: goods }) => paid ? [[paid, goods]] : [])).toEqual([
      { wood: 1, clay: 1 }, { wood: 1, reed: 1 }, { wood: 1, stone: 1 }, { clay: 1, reed: 1 }, { clay: 1, stone: 1 }, { reed: 1, stone: 1 },
    ].map(goods => [{ wood: 4 }, goods]))
    const copy = restored(session)
    expect(pick(session, offered, { gained: { reed: 1, stone: 1 } }).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ reed: 1, stone: 1 })
    expect(exchangesBy(session, CARD_ID)).toEqual([[{ wood: 4 }, { reed: 1, stone: 1 }]])
    const copied = changedGoods(copy)
    pick(copy, copy.getState(), { gained: { wood: 1, clay: 1 } })
    expect(copied()).toEqual({ wood: -3, clay: 1 })
  })

  it('positive: offers 1 trade for each of 2 trees cut at the same time', () => {
    const session = orchard([4, 4, 1])
    const gained = changedGoods(session)
    const second = pick(session, cut(session, 3), { gained: { reed: 1, stone: 1 } })
    expectOffer(second, CARD_ID)
    expect(pick(session, second, { gained: { clay: 1, stone: 1 } }).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ wood: 1, clay: 1, reed: 1, stone: 2 })
  })

  it('positive: a level-3 tree of W116_PlumOrchard trades its 3 wood', () => {
    const session = orchard([3], player => { player.minorPlayed.push('W116_PlumOrchard') })
    expect(offers(cut(session, 1))[0]).toMatchObject({ paid: { wood: 3 } })
  })

  it('negative: nothing for a lower tree or when declined', () => {
    expect(cut(orchard([3, 2]), 2).interaction.stateId).toBe('idle')
    const session = orchard([4, 4])
    const gained = changedGoods(session)
    const second = skip(session, cut(session, 2))
    expectOffer(second, CARD_ID)
    expect(skip(session, second).interaction.stateId).toBe('idle')
    expect(gained()).toEqual({ wood: 8 })
  })

  it('needs 3 occupations to be played', () => {
    const shop = (count: number) => irrigationGame((_state, player) => {
      player.minorHand = [CARD_ID, '__test_placeholder__']
      player.occupationPlayed = ['A114_Conjurer', 'A115_ChiefForester', 'A116_WoodHarvester'].slice(0, count)
    }, options)
    expect([3, 2].map(count => canPlayFromHand(shop(count), CARD_ID))).toEqual([true, false])
  })
})
