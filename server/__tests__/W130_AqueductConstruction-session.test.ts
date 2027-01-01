import { afterEach, describe, expect, it } from 'vitest'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { revealRoundSpaces } from './_helpers/session-fixtures'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, occupy, ok, skip, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W130_AqueductConstruction'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W130 Aqueduct Construction: %s', (_name, options) => {
  const quarry = (stone: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    state.round = 10
    revealRoundSpaces(state, 'western-quarry', 'eastern-quarry')
    player.minorPlayed = [CARD_ID]
    player.resources.wood = 1
    stock(state, 'western-quarry', { stone })
    configure(state, player)
  }, options)

  it.each([1, 2, 3])('positive: 1 wood turns %i stone on the space into as many canals', stone => {
    const session = quarry(stone)
    const edges = ['H-1-4', 'H-1-3', 'H-1-2'].slice(0, stone)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'western-quarry'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: stone } })
      expect(space(entry.state, 'western-quarry').resources.stone).toBe(0)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges }))
      expect(farmer(entry)).toMatchObject({ canals: edges, resources: { wood: 0, stone: 0, food: 20 } })
      expect(space(entry.state, 'western-quarry').takenBy).toHaveLength(1)
    })
  })

  it('positive: cider still gives the stone printed on the space', () => {
    const session = quarry(2, state => occupy(state, 1, 'western-quarry'))
    ok(session.takeAction(0, 'western-quarry'))
    accept(session, ok(session.resolveChoice(0, 'with-cider:western-quarry')))
    expectTurnEnd(session.commitSelectionChoice(0, { edges: ['H-1-4'] }))
    expect(farmer(session)).toMatchObject({ canals: ['H-1-4'], resources: { wood: 0, stone: 1, cider: 0 } })
  })

  it('negative: declining takes the stone', () => {
    const session = quarry(2)
    expectTurnEnd(skip(session, ok(session.takeAction(0, 'western-quarry'))))
    expect(farmer(session)).toMatchObject({ canals: [], resources: { wood: 1, stone: 2 } })
  })

  it('negative: no offer without wood, without a place for a canal, on another space or for another player', () => {
    expectTurnEnd(ok(quarry(2, (_state, player) => { player.resources.wood = 0 }).takeAction(0, 'western-quarry')))
    expectTurnEnd(ok(quarry(2, (_state, player) => { player.canals = getCanalEdgesInReach(player, 40) }).takeAction(0, 'western-quarry')))
    expectTurnEnd(ok(quarry(2, state => stock(state, 'forest', { wood: 3, stone: 1 })).takeAction(0, 'forest')))
    expectTurnEnd(ok(quarry(2, state => { state.currentPlayerIndex = 1; state.players[1]!.resources.wood = 1 }).takeAction(1, 'western-quarry')))
  })
})
