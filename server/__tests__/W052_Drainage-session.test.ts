import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import type { FarmTilePosition } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W052_Drainage'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W052 Drainage: %s', (_name, options) => {
  const site = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { wood: 4 })
    configure(state, player)
  }, options)
  const buildStables = (session: ReturnType<typeof site>, ...stables: FarmTilePosition[]) => {
    ok(session.takeAction(0, 'farm-expansion'))
    return ok(session.commitSelectionChoice(0, { stables }))
  }

  it.each([
    ['1 stable at the river', [at(0, 4)], 1],
    ['2 watered stables', [at(0, 4), at(2, 4)], 2],
    ['1 watered and 1 dry stable', [at(0, 4), at(0, 2)], 1],
  ])('positive: %s', (_case, stables, canals) => {
    const session = site()
    expectSameAfterUndoAndRestore(session, () => buildStables(session, ...stables), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: canals } })
      ok(entry.commitSelectionChoice(0, { edges: ['H-1-4', 'H-2-4'].slice(0, canals) }))
      expect(farmer(entry).canals).toHaveLength(canals)
      expect(farmer(entry).resources.wood).toBe(4 - 2 * stables.length)
    })
  })

  it('positive: a canal gives access to water', () => {
    expectOffer(buildStables(site((_state, player) => { player.canals = ['H-1-4', 'V-1-4'] }), at(1, 3)), CARD_ID)
  })

  it('negative: nothing for a dry stable or when declined', () => {
    expect(JSON.stringify(buildStables(site(), at(0, 2)).interaction)).not.toContain(CARD_ID)
    const declined = site()
    skip(declined, buildStables(declined, at(0, 4)))
    expect(farmer(declined).canals).toEqual([])
  })
})
