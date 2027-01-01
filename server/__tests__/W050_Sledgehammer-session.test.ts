import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, canPlayFromHand, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, pickTiles,
} from './_helpers/irrigation-card-session'
import { accept, field, ok, skip } from './_helpers/single-card-session'

const CARD_ID = 'W050_Sledgehammer'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W050 Sledgehammer: %s', (_name, options) => {
  const orchard = (configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    player.canals = ['H-1-4', 'V-0-4']
    player.fields = [field(0, 4)]
    Object.assign(player.resources, { fruit: 1, grain: 1 })
    configure(player)
  }, options)
  const plant = (session: GameSession) => {
    ok(session.takeAction(0, 'fruit-utilization'))
    return pickTiles(session, [at(1, 4)])
  }

  it('positive: offers a Sow action after Fruit Utilization', () => {
    const session = orchard()
    expectSameAfterUndoAndRestore(session, () => plant(session), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      accept(entry, offered)
      expectTurnEnd(entry.commitSelectionChoice(0, { crops: [{ ...at(0, 4), crop: 'grain' }] }))
      expect(farmer(entry).fields[0]!.stacks[0]).toMatchObject({ kind: 'grain' })
      expect(farmer(entry).resources.grain).toBe(0)
    })
  })

  it('negative: no offer without a crop, and none for another space', () => {
    expectTurnEnd(plant(orchard(player => { player.resources.grain = 0 })))
    expectTurnEnd(ok(orchard().takeAction(0, 'day-laborer')))
  })

  it('negative: declining sows nothing', () => {
    const session = orchard()
    expectTurnEnd(skip(session, plant(session)))
    expect(farmer(session).resources.grain).toBe(1)
  })

  it('negative: cannot be played without a grain field or vegetable field', () => {
    const hand = (fields: PlayerState['fields']) => orchard(player => {
      Object.assign(player, { fields, minorPlayed: [], minorHand: [CARD_ID, '__test_placeholder__'] })
    })
    expect(canPlayFromHand(hand([field(0, 4)]), CARD_ID)).toBe(false)
    expect(canPlayFromHand(hand([field(0, 4, 'grain')]), CARD_ID)).toBe(true)
    expect(canPlayFromHand(hand([field(0, 4, 'vegetable')]), CARD_ID)).toBe(true)
  })
})
