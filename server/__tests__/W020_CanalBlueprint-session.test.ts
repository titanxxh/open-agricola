import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import type { PlayerState } from '../../shared/contract/types'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const buildAfter = (session: GameSession, response: SessionResponse, edges: string[]) => {
  expect(waiting(response).request.kind).toBe('farm-select')
  expectTurnEnd(session.commitSelectionChoice(0, { edges }))
}

const nextRound = (session: GameSession): GameSession => {
  const next = restored(session)
  next.state.round += 1
  next.state.currentPlayerIndex = 0
  for (const entry of next.state.actionSpaces) entry.takenBy = []
  next.loadState(next.state)
  return next
}

const CARD_ID = 'W020_CanalBlueprint'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W020 Canal Blueprint: %s', (_name, options) => {
  const blueprint = (wood = 1, food = 1, configure: (player: PlayerState) => void = () => {}) => irrigationGame((_state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { wood, food })
    configure(player)
  }, options)

  it('positive: 1 food builds 2 canals besides those of Irrigation', () => {
    const session = blueprint()
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'irrigation'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 2 } })
      ok(entry.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3'] }))
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['V-0-4'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4', 'H-1-3', 'V-0-4'], resources: { wood: 0, food: 0, clay: 1 } })
    })
  })

  it('negative: works once in the game, but declining does not use it up', () => {
    const session = blueprint(3, 3)
    buildAfter(session, skip(session, ok(session.takeAction(0, 'irrigation'))), ['H-1-4'])
    const again = nextRound(session)
    expectOffer(ok(again.takeAction(0, 'irrigation')), CARD_ID)
    accept(again, again.getState())
    ok(again.commitSelectionChoice(0, { edges: ['H-1-3'] }))
    buildAfter(again, again.getState(), ['V-0-4'])
    const last = nextRound(again)
    expect(waiting(ok(last.takeAction(0, 'irrigation'))).request).toMatchObject({ farm: { maxSelections: 1 } })
  })

  it('negative: no offer without food or a place for a canal, and the card does not open Irrigation', () => {
    expect(waiting(ok(blueprint(1, 0).takeAction(0, 'irrigation'))).request.kind).toBe('farm-select')
    expect(blueprint(0).takeAction(0, 'irrigation').ok).toBe(false)
    expect(blueprint(1, 1, player => { player.canals = getCanalEdgesInReach(player, 40) }).takeAction(0, 'irrigation').ok).toBe(false)
  })
})
