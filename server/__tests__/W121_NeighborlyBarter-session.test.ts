import { afterEach, describe, expect, it } from 'vitest'
import { CROPS } from '../../shared/contract/field-crops'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { offers, ok, pick, settle, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W121_NeighborlyBarter'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W121 Neighborly Barter: %s', (_name, options) => {
  const shop = (playerCount = 2) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
  }, { ...options, playerCount })

  const choose = (session: ReturnType<typeof shop>, good: string) => {
    const menu = waiting(playFromHand(session, CARD_ID))
    expect(menu.playerIndex).toBe(0)
    expect(menu.request.options?.map(option => option.labelKey)).toEqual(['resources.grain', 'resources.vegetable', 'resources.fruit', 'resources.cider'])
    const option = menu.request.options!.find(entry => entry.labelKey === 'resources.' + good)!
    return settle(session, ok(session.resolveChoice(0, option.value)))
  }

  it.each(CROPS)('positive: taking %s automatically gives the right player cider', crop => {
    const session = shop()
    const mine = changedGoods(session)
    const theirs = changedGoods(session, 1)
    expectTurnEnd(choose(session, crop))
    expect(mine()).toEqual({ [crop]: 1 })
    expect(theirs()).toEqual({ cider: 1 })
    expect(farmer(session, 1).minorHand).toContain(CARD_ID)
  })

  it.each([2, 3])('only the player on the right can choose the crop among %i players', playerCount => {
    const session = shop(playerCount)
    const right = playerCount - 1
    const menu = choose(session, 'cider')
    expect(waiting(menu).playerIndex).toBe(right)
    expect(offers(menu).map(option => option.gained)).toEqual(CROPS.map(crop => ({ [crop]: 1 })))
    expect(farmer(session).resources.cider).toBe(2)
    expect(session.resolveChoice(0, offers(menu)[0]!.value).ok).toBe(false)
    for (const crop of CROPS) {
      const entry = restored(session)
      const deltas = entry.state.players.map((_player, seat) => changedGoods(entry, seat))
      expectTurnEnd(pick(entry, entry.getState(), { gained: { [crop]: 1 } }))
      expect(deltas.map(change => change())).toEqual(entry.state.players.map((_player, seat) => seat === right ? { [crop]: 1 } : {}))
      expect(farmer(entry, 1).minorHand).toContain(CARD_ID)
    }
  })

  it('negative: holding the card alone gives neither player any goods', () => {
    const session = shop()
    const mine = changedGoods(session)
    const theirs = changedGoods(session, 1)
    expectTurnEnd(session.takeAction(0, 'day-laborer'))
    expect(mine()).toEqual({ food: 2 })
    expect(theirs()).toEqual({})
  })
})
