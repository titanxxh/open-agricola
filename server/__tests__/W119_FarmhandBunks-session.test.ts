import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { CANAL_SUPPLY } from '../../shared/contract/irrigation'
import { irrigationVariants, ownMill } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, emptyHand, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick, skip, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W119_FarmhandBunks'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W119 Farmhand Bunks: %s', (_name, options) => {
  const bunks = (hand: string[], configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.occupationHand = hand
    stock(state, 'clay-pit', { clay: 1 })
    ownMill(state, 1, 'Pug', 'clay-pit')
    configure(state, player)
  }, options)

  it('positive: an occupation from the hand for 1 building resource and 1 cider', () => {
    const session = bunks(['A114_Conjurer', 'A115_ChiefForester'])
    const before = { ...farmer(session).resources }
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'clay-pit'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const hand = accept(entry, offered)
      expect(waiting(hand).request.options?.map(({ value }) => value)).toEqual(['occ:A114_Conjurer', 'occ:A115_ChiefForester'])
      const resource = ok(entry.resolveChoice(0, 'occ:A115_ChiefForester'))
      expect(offers(resource).map(({ gained }) => gained)).toEqual([{ wood: 1 }, { clay: 1 }, { reed: 1 }, { stone: 1 }])
      expectTurnEnd(pick(entry, resource, { gained: { stone: 1 } }))
      expect(farmer(entry)).toMatchObject({ occupationHand: ['A114_Conjurer'], resources: { stone: before.stone + 1, clay: before.clay + 1, cider: 2 } })
    })
  })

  it('negative: declining, an empty hand, a space without a mill and another player discard nothing', () => {
    const declined = bunks(['A114_Conjurer'])
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'clay-pit'))))
    expect(farmer(declined)).toMatchObject({ occupationHand: ['A114_Conjurer'], resources: { cider: 1 } })
    expectTurnEnd(ok(emptyHand(bunks(['A114_Conjurer']), 'occupationHand').takeAction(0, 'clay-pit')))
    expectTurnEnd(ok(bunks(['A114_Conjurer']).takeAction(0, 'day-laborer')))
    expectTurnEnd(ok(bunks(['A114_Conjurer'], state => { state.currentPlayerIndex = 1 }).takeAction(1, 'clay-pit')))
  })

  it('negative: does not open an empty Fishing with nothing to do at the Brine Mill', () => {
    const open = (canals: number) => bunks(['A114_Conjurer'], state => {
      stock(state, 'fishing', { food: 0 })
      ownMill(state, 1, 'Brine', 'fishing')
      state.players[1]!.canals = Array.from({ length: canals }, () => 'H-1-4')
    }).takeAction(0, 'fishing').ok
    expect([open(CANAL_SUPPLY), open(0)]).toEqual([false, true])
  })
})
