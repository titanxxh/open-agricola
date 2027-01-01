import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, follow, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W051_FoundationTrench'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W051 Foundation Trench: %s', (_name, options) => {
  const site = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { wood: 10, reed: 4 })
    configure(state, player)
  }, options)
  const buildRooms = (session: ReturnType<typeof site>, count = 1, seat = 0) => {
    follow(session, ok(session.takeAction(seat, 'farm-expansion')), 'construct')
    return ok(session.commitSelectionChoice(seat, { rooms: [at(0, 0), at(0, 1)].slice(0, count) }))
  }

  it.each([1, 2])('positive: building %i room(s) offers exactly 1 canal for free', rooms => {
    const session = site()
    expectSameAfterUndoAndRestore(session, () => buildRooms(session, rooms), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 1 } })
      ok(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry)).toMatchObject({ rooms: 2 + rooms, canals: ['H-1-4'], resources: { wood: 10 - 5 * rooms } })
    })
  })

  it('negative: no canal when declined, for a stable or for another player', () => {
    const declined = site()
    skip(declined, buildRooms(declined))
    expect(farmer(declined).canals).toEqual([])
    const stable = site()
    follow(stable, ok(stable.takeAction(0, 'farm-expansion')), 'stables')
    expect(JSON.stringify(ok(stable.commitSelectionChoice(0, { stables: [at(0, 4)] })).interaction)).not.toContain(CARD_ID)
    const other = site(state => {
      state.currentPlayerIndex = 1
      Object.assign(state.players[1]!.resources, { wood: 5, reed: 2 })
    })
    expectTurnEnd(buildRooms(other, 1, 1))
  })
})
