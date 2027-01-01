import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, expectOffer, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, occupy, offers, ok, skip, stock, waiting } from './_helpers/single-card-session'

const expectSameAfterUndoAndRestoreRound = (session: GameSession, play: (session: GameSession) => void) => {
  play(restored(session))
  play(session)
}

const CARD_ID = 'W028_OddBrew'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W028 Odd Brew: %s', (_name, options) => {
  const tavern = (configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.minorHand = ['A046_ClawKnife']
    stock(state, 'clay-pit', { clay: 2 })
    occupy(state, 1, 'clay-pit')
    state.ordinaryCardDecks.minor = ['A012_DrinkingTrough', 'A005_ClayEmbankment', 'A088_HedgeKeeper']
    configure(state, player)
  }, options)
  const drink = (session: GameSession, seat = 0, spaceId = 'clay-pit') => {
    ok(session.takeAction(seat, spaceId))
    return ok(session.resolveChoice(seat, `with-cider:${spaceId}`))
  }

  it('positive: plays the drawn minor improvement at no cost before the space is used', () => {
    const session = tavern()
    expectSameAfterUndoAndRestoreRound(session, entry => {
      const offered = drink(entry)
      expectOffer(offered, CARD_ID)
      expect(farmer(entry).resources).toMatchObject({ clay: 0, cider: 0 })
      expectTurnEnd(accept(entry, offered))
      expect(farmer(entry)).toMatchObject({
        minorPlayed: [CARD_ID, 'A012_DrinkingTrough'], minorHand: ['A046_ClawKnife'], resources: { clay: 3, wood: 0 },
      })
    })
  })

  it('positive: a drink with the player\'s own person draws the card for the player', () => {
    const session = tavern((state, player) => {
      space(state, 'clay-pit').takenBy = [{ playerId: player.id, workerId: player.workers[1]!.id }]
    })
    expectTurnEnd(accept(session, drink(session)))
    expect(farmer(session).minorPlayed).toContain('A012_DrinkingTrough')
    expect(farmer(session, 1).minorHand).not.toContain('A005_ClayEmbankment')
  })

  it('positive: a drawn card with several costs keeps each of them as a free choice', () => {
    const session = tavern(state => { state.ordinaryCardDecks.minor = ['W114_FarmHands', 'A005_ClayEmbankment'] })
    const costs = offers(accept(session, drink(session)))
    expect(costs.map(({ paid }) => paid?.food)).toEqual([0, 0, 0])
    const limits = costs.map(({ value }) => {
      const entry = restored(session)
      return waiting(accept(entry, ok(entry.resolveChoice(0, value)))).request.farm?.maxSelections
    })
    expect(limits.toSorted()).toEqual([2, 3, 4])
  })

  it('negative: no offer when the drawn card misses its prerequisite', () => {
    const session = tavern(state => { state.ordinaryCardDecks.minor = ['A041_VegetableSlicer', 'A005_ClayEmbankment'] })
    const unmet = tavern(state => { state.ordinaryCardDecks.minor = ['W046_HollowedLogs', 'A005_ClayEmbankment'] })
    expectOffer(drink(session), CARD_ID)
    expectTurnEnd(drink(unmet))
    expect(farmer(unmet).minorHand).toEqual(['A046_ClawKnife', 'W046_HollowedLogs'])
  })

  it('negative: once in a round, and declining does not use it up', () => {
    expectTurnEnd(drink(tavern((state, player) => { player.cardStates[CARD_ID] = { extraData: { usedRound: state.round } } })))
    const declined = tavern()
    expectTurnEnd(skip(declined, drink(declined)))
    expect(farmer(declined).cardStates[CARD_ID]?.extraData?.usedRound).toBeUndefined()
    expect(farmer(declined).minorHand).toEqual(['A046_ClawKnife', 'A012_DrinkingTrough'])
  })

  it('negative: no offer without a drink, with an empty deck, or when another player drinks', () => {
    expectTurnEnd(ok(tavern().takeAction(0, 'day-laborer')))
    expectTurnEnd(drink(tavern(state => { state.ordinaryCardDecks.minor = [] })))
    const other = tavern((state, player) => {
      state.currentPlayerIndex = 1
      space(state, 'clay-pit').takenBy = [{ playerId: player.id, workerId: player.workers[0]!.id }]
    })
    expectTurnEnd(drink(other, 1))
  })
})
