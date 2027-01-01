import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, ok, skip, stock } from './_helpers/single-card-session'

const CARD_ID = 'W018_FishingWeir'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W018 Fishing Weir: %s', (_name, options) => {
  const farm = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    configure(state, player)
  }, options)

  it('positive: each use of Fishing offers 1 free canal', () => {
    const session = farm(state => stock(state, 'fishing', { food: 2 }))
    const gained = changedGoods(session)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'fishing'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      accept(entry, offered)
      expect(entry.commitSelectionChoice(0, { edges: ['H-1-4', 'H-1-3'] }).ok).toBe(false)
      expectTurnEnd(entry.commitSelectionChoice(0, { edges: ['H-1-4'] }))
      expect(farmer(entry).canals).toEqual(['H-1-4'])
      expect(farmer(entry).resources).toMatchObject({ food: 22, wood: 0 })
    })
    expect(gained()).toEqual({})
  })

  it('positive: also when the Brine Mill covers Fishing', () => {
    const session = farm(state => { stock(state, 'fishing', { food: 2 }); ownMill(state, 1, 'Brine', 'fishing') })
    expectOffer(ok(session.takeAction(0, 'fishing')), CARD_ID)
  })

  it('negative: declining, another space and another player build no canal', () => {
    const declined = farm(state => stock(state, 'fishing', { food: 2 }))
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'fishing'))))
    expect(farmer(declined)).toMatchObject({ canals: [], resources: { food: 22 } })

    expectTurnEnd(ok(farm(state => stock(state, 'reed-bank', { reed: 1 })).takeAction(0, 'reed-bank')))
    expectTurnEnd(ok(farm(state => { state.currentPlayerIndex = 1; stock(state, 'fishing', { food: 2 }) }).takeAction(1, 'fishing')))
  })
})
