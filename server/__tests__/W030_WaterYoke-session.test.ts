import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import { irrigationVariants, mill, ownMill, space } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, pickTiles,
} from './_helpers/irrigation-card-session'
import { accept, occupy, ok, pick, skip, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W030_WaterYoke'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W030 Water Yoke: %s', (_name, options) => {
  const yoke = (goods: Partial<Resource>, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { food: 1, ...goods })
      configure(state, player)
    }, options)

  it('positive: 1 food gives the effects of Irrigation before the trees are planted', () => {
    const session = yoke({ wood: 2, fruit: 1 })
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'fruit-utilization'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      expect(waiting(accept(entry, offered)).request).toMatchObject({ farm: { farmType: 'canal', maxSelections: 2 } })
      ok(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry)).toMatchObject({ canals: ['H-1-4'], resources: { food: 0, wood: 1, clay: 1, fruit: 1 } })
      expectTurnEnd(pickTiles(entry, [at(1, 4)]))
      expect(farmer(entry).fruitTrees).toMatchObject([{ row: 1, col: 4 }])
    })
  })

  it('positive: uses the changed effects when a mill covers Irrigation, and does not occupy it', () => {
    const session = yoke({ wood: 4, fruit: 1 }, state => { ownMill(state, 1, 'Drainage', 'irrigation'); occupy(state, 1, 'irrigation') })
    expect(waiting(accept(session, ok(session.takeAction(0, 'fruit-utilization')))).request).toMatchObject({ farm: { maxSelections: 4 } })
    pick(session, ok(session.commitSelectionChoice(0, { edges: ['H-1-4'] })), { gained: { stone: 1 } })
    expect(farmer(session).resources).toMatchObject({ food: 0, wood: 3, stone: 1, clay: 0 })
    expect(space(session.state, 'irrigation').takenBy).toHaveLength(1)
    expect(farmer(session, 1).cardStates[mill('Drainage')]?.counters ?? {}).toEqual({})
  })

  it('negative: no offer without food or wood, and the card does not open Fruit Utilization', () => {
    for (const goods of [{ wood: 2, fruit: 1, food: 0 }, { wood: 0, fruit: 1 }]) {
      expect(waiting(ok(yoke(goods).takeAction(0, 'fruit-utilization'))).request.kind).toBe('selection')
    }
    expect(yoke({ wood: 2, fruit: 0 }).takeAction(0, 'fruit-utilization').ok).toBe(false)
  })

  it('negative: declining and another space have no effect', () => {
    const session = yoke({ wood: 2, fruit: 1 })
    expect(waiting(skip(session, ok(session.takeAction(0, 'fruit-utilization')))).request.kind).toBe('selection')
    expect(farmer(session)).toMatchObject({ canals: [], resources: { food: 1, wood: 2, clay: 0 } })
    expectTurnEnd(ok(yoke({ wood: 2 }).takeAction(0, 'day-laborer')))
  })
})
