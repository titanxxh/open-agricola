import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getCanalEdgesInReach } from '../../shared/domain/canals'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { irrigationVariants, space } from './_helpers/irrigation-fixtures'
import {
  changedGoods, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame, restored,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, pick, skip, stock, waiting } from './_helpers/single-card-session'

const CARD_ID = 'W125_LoggingCanal'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W125 Logging Canal: %s', (_name, options) => {
  const farm = (count: number, configure: (state: GameState, player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    player.minorPlayed = [CARD_ID]
    player.canals = getCanalEdgesInReach(player, 40).slice(0, count)
    stock(state, 'forest', { wood: 3 })
    configure(state, player)
  }, options)

  it.each([4, 7, 12, 13])('positive: with %i canals returns one wood for only the highest tier', count => {
    const session = farm(count)
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'forest'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const end = accept(entry, offered)
      expectTurnEnd(end)
      expect(space(entry.state, 'forest').resources.wood).toBe(1)
      expect(farmer(entry).resources).toMatchObject({ wood: 2, food: count < 8 ? 21 : 20 })
      expect(bonusScore(end, CARD_ID)).toBe(count >= 12 ? 1 : 0)
    })
  })

  it.each([8, 11])('with %i canals chooses only among the four building resources', count => {
    const session = farm(count)
    const gained = changedGoods(session)
    const choice = accept(session, ok(session.takeAction(0, 'forest')))
    expect(offers(choice).map(option => option.gained)).toEqual([{ wood: 1 }, { clay: 1 }, { reed: 1 }, { stone: 1 }])
    const end = pick(session, choice, { gained: { reed: 1 } })
    expectTurnEnd(end)
    expect(gained()).toEqual({ wood: 2, reed: 1 })
    expect(bonusScore(end, CARD_ID)).toBe(0)
    expect(space(session.state, 'forest').resources.wood).toBe(1)
  })

  it('cannot accept a stale reward after discarding the wood', () => {
    const session = farm(4)
    const menu = ok(session.takeAction(0, 'forest'))
    const offered = waiting(menu).request.options!.find(option => option.sourceCard === CARD_ID)!
    expectOffer(menu, CARD_ID)
    ok(session.takeAnytimeAction(0, 'discard-goods'))
    const discarded = ok(session.commitSelectionChoice(0, { resourceCounts: { wood: 3 } }))
    const enabled = waiting(discarded).request.options?.filter(option => !option.disabled).map(option => option.value)
    const stale = session.resolveChoice(0, offered.value)
    expect(enabled).toEqual(['__skip__'])
    expect(stale.ok).toBe(false)
    expect(waiting(stale).request.kind).toBe('choice')
    expectTurnEnd(skip(session, session.getState()))
    expect(farmer(session).resources).toMatchObject({ wood: 0, food: 20 })
    expect(space(session.state, 'forest').resources.wood).toBe(0)
  })

  it('negative: declining preserves the use, accepting spends it for this round only', () => {
    const again = (session: ReturnType<typeof farm>, nextRound = false) => {
      const entry = restored(session)
      if (nextRound) entry.state.round++
      entry.state.currentPlayerIndex = 0
      space(entry.state, 'forest').takenBy = []
      stock(entry.state, 'forest', { wood: 3 })
      entry.loadState(entry.state)
      return entry
    }
    const declined = farm(4)
    expectTurnEnd(skip(declined, ok(declined.takeAction(0, 'forest'))))
    expect(farmer(declined).resources).toMatchObject({ wood: 3, food: 20 })
    expect(space(declined.state, 'forest').resources.wood).toBe(0)
    const accepted = again(declined)
    expectTurnEnd(accept(accepted, ok(accepted.takeAction(0, 'forest'))))
    expectTurnEnd(again(accepted).takeAction(0, 'forest'))
    expectOffer(again(accepted, true).takeAction(0, 'forest'), CARD_ID)
  })

  it('negative: no benefit with fewer than four canals, on other spaces or for the other player', () => {
    const short = farm(3)
    expectTurnEnd(short.takeAction(0, 'forest'))
    expect(farmer(short).resources.wood).toBe(3)
    expectTurnEnd(farm(4, (state, player) => {
      stock(state, 'clay-pit', { clay: 2 })
      player.resources.wood = 1
    }).takeAction(0, 'clay-pit'))
    const other = farm(4, (state, player) => {
      state.currentPlayerIndex = 1
      state.players[1]!.canals = [...player.canals!]
    })
    expectTurnEnd(other.takeAction(1, 'forest'))
    expect(farmer(other, 1).resources.wood).toBe(3)
  })
})
