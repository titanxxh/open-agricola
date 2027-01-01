import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'

import { enterHarvestRound, irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
  startNextRound,
} from './_helpers/irrigation-card-session'
import { accept, field, offersCard, ok, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W105_RiverTerraces'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W105 River Terraces: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.canals = ['H-1-4', 'V-0-4']
    Object.assign(player.resources, { grain: 1, vegetable: 1 })
    configure(state, player)
  }, options)
  const plow = (session: ReturnType<typeof farm>, row: number, col: number, seat = 0) => {
    ok(session.takeAction(seat, 'farmland'))
    return ok(session.commitSelectionChoice(seat, { tile: at(row, col) }))
  }

  it('positive: sows in the new field next to 3 canals, and only there', () => {
    const session = farm((_state, player) => { player.fields = [field(1, 4)] })
    expectSameAfterUndoAndRestore(session, () => plow(session, 0, 4), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'sow', maxSelections: 1, selectableFields: [{ tile: at(0, 4) }] } })
      expectTurnEnd(entry.commitSelectionChoice(0, { crops: [{ ...at(0, 4), crop: 'vegetable' }] }))
      expect(farmer(entry).fields.find(({ row }) => row === 0)).toMatchObject({ stacks: [{ kind: 'vegetable' }] })
      expect(farmer(entry).fields.find(({ row }) => row === 1)).toMatchObject({ stacks: [] })
    })
  })

  it('negative: nothing for the field of Field Servant, which comes with a vegetable', () => {
    const session = farm((state, player) => {
      enterHarvestRound(state, 2)
      Object.assign(player, { houseType: 'stone', occupationPlayed: ['H091_FieldServant'] })
      player.resources.food = 10
    })
    accept(session, startNextRound(session))
    expect(offersCard(ok(session.commitSelectionChoice(0, { tile: at(0, 4) })), CARD_ID)).toBe(false)
    expect(farmer(session)).toMatchObject({ fields: [{ stacks: [{ kind: 'vegetable', remaining: 1 }] }], resources: { grain: 1, vegetable: 1, food: 8 } })
  })

  it('negative: nothing with 2 canals, without a crop, when declined or for another player', () => {
    expectTurnEnd(plow(farm((_state, player) => { player.canals = ['H-1-4'] }), 0, 4))
    expectTurnEnd(plow(farm((_state, player) => { Object.assign(player.resources, { grain: 0, vegetable: 0 }) }), 0, 4))
    const declined = farm()
    expectTurnEnd(skip(declined, plow(declined, 0, 4)))
    expect(farmer(declined)).toMatchObject({ fields: [field(0, 4)], resources: { grain: 1, vegetable: 1 } })
    const other = farm(state => {
      state.currentPlayerIndex = 1
      Object.assign(state.players[1]!, { canals: ['H-1-4', 'V-0-4'] })
      state.players[1]!.resources.grain = 1
    })
    expectTurnEnd(plow(other, 0, 4, 1))
  })
})
