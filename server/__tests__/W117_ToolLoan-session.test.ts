import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import type { GameSession } from '../game/authoritative-session'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  disposeIrrigationSessions, expectOffer, expectTurnEnd, farmer, irrigationGame, react, restored,
} from './_helpers/irrigation-card-session'
import { accept, occupy, ok, skip, stock } from './_helpers/single-card-session'

const CARD_ID = 'W117_ToolLoan'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W117 Tool Loan: %s', (_name, options) => {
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

  it('positive: discards the drawn minor improvement for 3 food before the space is used', () => {
    for (const session of [tavern(), restored(tavern())]) {
      const offered = drink(session)
      expectOffer(offered, CARD_ID)
      expect(farmer(session).resources).toMatchObject({ clay: 0, cider: 0 })
      expectTurnEnd(accept(session, offered))
      expect(farmer(session)).toMatchObject({ minorHand: ['A046_ClawKnife'], resources: { food: 23, clay: 3 } })
      expect(farmer(session, 1).minorHand).toContain('A005_ClayEmbankment')
    }
  })

  it('negative: another effect that takes the drawn card away leaves nothing to discard', () => {
    const brew = tavern((_state, player) => { player.minorPlayed = [CARD_ID, 'W028_OddBrew'] })
    const played = accept(brew, react(brew, drink(brew), 'W028_OddBrew'))
    expectTurnEnd(played)
    expect(farmer(brew)).toMatchObject({ minorHand: ['A046_ClawKnife'], resources: { food: 20 } })
  })

  it.each([
    ['another card', 'A046_ClawKnife', true],
    ['the drawn card', 'A012_DrinkingTrough', false],
  ])('negative: after a discard of %s only the drawn card counts', (_case, discarded, stillOffered) => {
    const session = tavern((state, player) => {
      player.minorPlayed = [CARD_ID, 'W127_MastersEndorsement']
      occupy(state, 1, 'fruit-seeds')
    })
    const response = accept(session, react(session, drink(session, 0, 'fruit-seeds'), 'W127_MastersEndorsement'))
    const next = ok(session.resolveChoice(0, `min:${discarded}`))
    expect(response.ok).toBe(true)
    expect(JSON.stringify(next.interaction).includes(CARD_ID)).toBe(stillOffered)
  })

  it('negative: declining keeps the card, and a use without a drink offers nothing', () => {
    const declined = tavern()
    expectTurnEnd(skip(declined, drink(declined)))
    expect(farmer(declined)).toMatchObject({ minorHand: ['A046_ClawKnife', 'A012_DrinkingTrough'], resources: { food: 20 } })
    expectTurnEnd(ok(tavern().takeAction(0, 'day-laborer')))
  })

  it('negative: an empty deck or the drink of another player gives no offer', () => {
    expectTurnEnd(drink(tavern(state => { state.ordinaryCardDecks.minor = [] })))
    const other = tavern((state, player) => {
      state.currentPlayerIndex = 1
      space(state, 'clay-pit').takenBy = [{ playerId: player.id, workerId: player.workers[0]!.id }]
    })
    expectTurnEnd(drink(other, 1))
  })
})
