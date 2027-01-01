import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { bonusScore } from './_helpers/card-play-lifecycle'
import { canalsForLevel, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { field, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W103_MasterworkIrrigation'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W103 Masterwork Irrigation: %s', (_name, options) => {
  const lowerCanals = ['H-2-4', 'V-1-4']
  const farm = (usage = 4, canals = [...canalsForLevel(4), ...lowerCanals], configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      revealRoundSpaces(state, 'grain-utilization')
      player.minorPlayed = [CARD_ID]
      player.cardStates[CARD_ID] = { counters: { usage } }
      player.fields = [field(0, 4), field(1, 4), field(0, 2)]
      player.canals = canals
      player.resources.grain = 3
      configure(state, player)
    }, options)
  const sow = (session: ReturnType<typeof farm>, ...rows: number[]) => {
    ok(session.takeAction(0, 'grain-utilization'))
    return ok(session.commitSelectionChoice(0, { crops: rows.map(row => ({ ...at(row, 4), crop: 'grain' as const })) }))
  }
  const counters = (session: ReturnType<typeof farm>) => farmer(session).cardStates[CARD_ID]?.counters?.usage

  it('positive: gets 4 counters when played', () => {
    const session = irrigationGame((_state, player) => { player.minorHand = [CARD_ID, '__test_placeholder__']; Object.assign(player.resources, { wood: 1, reed: 1 }) }, options)
    expectTurnEnd(playFromHand(session, CARD_ID))
    expect(counters(session)).toBe(4)
  })

  it.each([
    ['1 field', [0], 4, 1],
    ['2 fields', [0, 1], 4, 2],
    ['1 of 2 fields', [0, 1], 4, 1],
    ['2 fields with 1 counter left', [0, 1], 1, 1],
  ])('positive: counters for %s next to 4 canals', (_case, rows, usage, points) => {
    const session = farm(usage)
    expectSameAfterUndoAndRestore(session, () => sow(session, ...rows), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const amounts = waiting(offered).request.options!.slice(0, -1)
      expect(amounts).toHaveLength(Math.min(rows.length, usage))
      const end = ok(entry.resolveChoice(0, amounts[points - 1]!.value))
      expectTurnEnd(end)
      expect(bonusScore(end, CARD_ID)).toBe(points)
      expect(counters(entry)).toBe(usage - points)
    })
  })

  it('negative: keeps the counters when declined', () => {
    const session = farm()
    const end = skip(session, sow(session, 0, 1))
    expectTurnEnd(end)
    expect([bonusScore(end, CARD_ID), counters(session)]).toEqual([0, 4])
  })

  it('negative: nothing next to 3 canals or without counters', () => {
    for (const [session, usage] of [[farm(4, canalsForLevel(3)), 4], [farm(0), 0]] as const) {
      const end = sow(session, 0)
      expectTurnEnd(end)
      expect(bonusScore(end, CARD_ID)).toBe(0)
      expect(counters(session)).toBe(usage)
    }
  })
})
