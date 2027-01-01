import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import {
  at, changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W107_SpringAwakening'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W107 Spring Awakening: %s', (_name, options) => {
  const shop = (configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorHand = [CARD_ID, '__test_placeholder__']
    Object.assign(player.resources, { cider: 1, grain: 1, vegetable: 1 })
    configure(player)
  }, options)
  const plow = (session: ReturnType<typeof shop>, row: number, col: number) => {
    const offered = playFromHand(session, CARD_ID)
    expectOffer(offered, CARD_ID)
    accept(session, offered)
    return ok(session.commitSelectionChoice(0, { tile: at(row, col) }))
  }

  it('positive: plows 1 field and sows in it when it has water', () => {
    const session = shop(player => { player.fields = [field(1, 4)] })
    const gained = changedGoods(session)
    expectSameAfterUndoAndRestore(session, () => plow(session, 0, 4), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const sowing = accept(entry, offered)
      expect(waiting(sowing).request).toMatchObject({ farm: { farmType: 'sow', maxSelections: 1, selectableFields: [{ tile: at(0, 4) }] } })
      expect(entry.commitSelectionChoice(0, { crops: [{ ...at(1, 4), crop: 'grain' }] }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { crops: [{ ...at(0, 4), crop: 'vegetable' }] }))
      expect(farmer(entry).fields.find(({ row }) => row === 0)).toMatchObject({ stacks: [{ kind: 'vegetable' }] })
      expect(farmer(entry).fields).toHaveLength(2)
    })
    expect(gained()).toEqual({})
  })

  it('positive: sows the only crop without another question', () => {
    const session = shop(player => { player.resources.grain = 0 })
    expectTurnEnd(accept(session, plow(session, 0, 4)))
    expect(farmer(session).fields).toMatchObject([{ ...at(0, 4), stacks: [{ kind: 'vegetable' }] }])
  })

  it('negative: does not sow in a dry field, also when W089_FertileSoil opens dry fields', () => {
    for (const minorPlayed of [[], ['W089_FertileSoil']]) {
      const session = shop(player => { player.minorPlayed = minorPlayed })
      expectTurnEnd(plow(session, 0, 2))
      expect(farmer(session).fields).toEqual([field(0, 2)])
    }
  })

  it('negative: nothing when declined, without seeds, or for a field plowed by another action', () => {
    const noField = shop()
    expectTurnEnd(skip(noField, playFromHand(noField, CARD_ID)))
    expect(farmer(noField)).toMatchObject({ fields: [], minorPlayed: [CARD_ID] })

    const noSeed = shop(player => { Object.assign(player.resources, { grain: 0, vegetable: 0 }) })
    expectTurnEnd(plow(noSeed, 0, 4))

    const notSown = shop()
    expectTurnEnd(skip(notSown, plow(notSown, 0, 4)))
    expect(farmer(notSown)).toMatchObject({ fields: [field(0, 4)], resources: { grain: 1, vegetable: 1 } })

    const farmland = shop(player => { player.minorHand = ['__test_placeholder__']; player.minorPlayed = [CARD_ID] })
    ok(farmland.takeAction(0, 'farmland'))
    expectTurnEnd(farmland.commitSelectionChoice(0, { tile: at(0, 4) }))
  })
})
