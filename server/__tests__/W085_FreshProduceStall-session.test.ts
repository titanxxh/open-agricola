import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, exchangesBy, expectOffer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick, skip } from './_helpers/single-card-session'

const CARD_ID = 'W085_FreshProduceStall'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W085 Fresh Produce Stall: %s', (_name, options) => {
  const stall = (goods: Partial<PlayerState['resources']>, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, goods)
    configure(player)
    enterHarvestRound(state, 2)
  }, options)
  const trades = [
    [{ grain: 1 }, { vegetable: 1 }], [{ grain: 1 }, { fruit: 1 }], [{ fruit: 1 }, { grain: 1 }], [{ fruit: 1 }, { vegetable: 1 }],
  ] as const

  it.each(trades)('positive: exchanges %o for %o, once in the work phase', (paid, gained) => {
    const session = stall({ grain: 2, fruit: 2 })
    const change = changedGoods(session)
    const offered = ok(session.performRoundEnd())
    expectOffer(offered, CARD_ID)
    const menu = accept(session, offered)
    expect(offers(menu).flatMap(offer => offer.paid ? [[offer.paid, offer.gained]] : [])).toEqual(trades)
    const copy = restored(session)
    const copied = changedGoods(copy)
    const traded = { ...Object.fromEntries(Object.keys(paid).map(good => [good, -1])), ...gained }
    for (const entry of [session, copy]) {
      const working = pick(entry, entry.getState(), { paid, gained })
      expect(working.interaction.stateId).toBe('idle')
      expect(working.state).toMatchObject({ round: 3, roundPhase: 'work' })
      expect(exchangesBy(entry, CARD_ID)).toEqual([[paid, gained]])
    }
    expect([change(), copied()]).toEqual([traded, traded])
  })

  it('positive: offers only the trades that the player can pay', () => {
    const session = stall({ grain: 1 })
    expect(offers(accept(session, session.performRoundEnd())).map(({ paid }) => paid)).toEqual([{ grain: 1 }, { grain: 1 }])
  })

  it('negative: nothing when declined, without grain and fruit or in the hand', () => {
    const declined = stall({ grain: 1 })
    const change = changedGoods(declined)
    expect(skip(declined, declined.performRoundEnd()).interaction.stateId).toBe('idle')
    expect(change()).toEqual({})
    for (const session of [stall({}), stall({ grain: 1 }, player => { player.minorPlayed = []; player.minorHand = [CARD_ID] })]) {
      expect(ok(session.performRoundEnd()).interaction.stateId).toBe('idle')
    }
  })
})
